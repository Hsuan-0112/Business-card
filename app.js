import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

/* ============================================================
 * 1. Firebase 專案設定
 * ============================================================ */
const firebaseConfig = {
  apiKey: "AIzaSyBa0cU92Zw_r6VScI11azqR5OymqmWuHRw",
  authDomain: "business-card-ed16e.firebaseapp.com",
  projectId: "business-card-ed16e",
  storageBucket: "business-card-ed16e.firebasestorage.app",
  messagingSenderId: "343681889137",
  appId: "1:343681889137:web:4e0bf39f76def3db8d3cd0"
};

/* ============================================================
 * 2. 最高管理員清單（請替換為您本人的 Google Email，全部小寫）
 *    注意：請務必同步修改 firestore.rules 裡的 isSuperAdmin() 清單！
 * ============================================================ */
const PLACEHOLDER_ADMIN = "your-admin-email@gmail.com";
const SUPER_ADMIN_EMAILS = [
  "katherine27638@gmail.com"
].map(e => e.trim().toLowerCase());

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

const contactsRef = collection(db, "contacts");
const allowedUsersRef = collection(db, "allowedUsers");
const accessRequestsRef = collection(db, "accessRequests");

/* ============================================================
 * 3. 應用程式狀態
 * ============================================================ */
// 僅限本機 localhost 加上 ?demo=1 時啟用純前端假資料預覽，絕不影響 GitHub Pages 正式安全管制
const IS_LOCAL_DEMO =
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
  new URLSearchParams(window.location.search).get("demo") === "1";

let currentUser = null;
let currentRole = null; // "super_admin" | "admin" | "member" | null
let isAuthorized = false;

let contacts = [];
let allowedUsers = [];
let accessRequests = [];

let activeCategory = "ALL";
let previewObjectUrl = null;

let unsubContacts = null;
let unsubAllowed = null;
let unsubRequests = null;

const $ = id => document.getElementById(id);

const CARD_ACCENTS = [
  "var(--accent-0)",
  "var(--accent-1)",
  "var(--accent-2)",
  "var(--accent-3)",
  "var(--accent-4)",
  "var(--accent-5)"
];

const THEME_LABELS = {
  "sketch-notebook": "手繪・奶油筆記本",
  "sketch-esg": "手繪・ESG 永續森活",
  "sketch-watercolor": "手繪・粉彩水彩手帳",
  "sketch-blueprint": "手繪・建築師藍圖",
  "sketch-chalkboard": "手繪・教室黑板粉筆",
  "hd2d-octopath": "HD-2D・旅人暖光酒館",
  "hd2d-emerald": "HD-2D・秘境森光遺跡",
  "hd2d-sunset": "HD-2D・黃昏海港夕照",
  "hd2d-cyber": "HD-2D・霓虹雨夜都市"
};

/* ============================================================
 * 4. 初始化：檢查設定提示與深淺色主題
 * ============================================================ */
initSetupBanner();
initTheme();
bindEvents();
if (IS_LOCAL_DEMO) {
  startLocalDemoMode();
}

function startLocalDemoMode() {
  currentUser = { email: "katherine27638@gmail.com", displayName: "Katherine" };
  currentRole = "super_admin";
  isAuthorized = true;

  const banner = $("setupBanner");
  banner.classList.remove("hidden");
  banner.innerHTML =
    `<div><strong>本機預覽展示模式（範例假資料）：</strong>` +
    `此畫面僅供本機驗收設計與互動功能，不會讀寫真實資料庫；上傳至 GitHub Pages 後此預覽模式會自動停用。 ` +
    `<a href="/" style="color:inherit;font-weight:800;text-decoration:underline;margin-left:6px;">返回真實登入畫面</a></div>`;

  updateHeaderForSignedInUser(currentUser, "最高管理員・展示");
  $("adminPanelBtn").classList.remove("hidden");
  $("mnavAdminBtn").classList.remove("hidden");
  showView("workspace");

  contacts = [
    {
      id: "demo-1",
      name: "陳志明",
      company: "星辰雲端科技股份有限公司",
      title: "資深業務總監",
      mobile: "0912-345-678",
      phone: "(02) 2720-8899 #120",
      email: "ming.chen@starcloud.com.tw",
      address: "台北市信義區松仁路100號12樓",
      website: "https://starcloud.example.com",
      lineId: "@ming_star",
      category: "客戶",
      tags: "VIP、台北、雲端軟體",
      note: "2026 台北電腦展認識，對年度系統導入有高度興趣。"
    },
    {
      id: "demo-2",
      name: "林雅婷",
      company: "禾豐精密工業有限公司",
      title: "採購經理",
      mobile: "0928-654-321",
      phone: "(04) 2359-1122",
      email: "yating.lin@hefeng.com.tw",
      address: "台中市西屯區工業區一路88號",
      website: "https://hefeng.example.com",
      lineId: "yating_hf",
      category: "廠商",
      tags: "台中、長期配合、報價快",
      note: "固定每季更新報價單，聯絡優先用 LINE。"
    },
    {
      id: "demo-3",
      name: "張家豪",
      company: "啟創設計顧問工作室",
      title: "創意總監",
      mobile: "0935-777-888",
      phone: "(02) 2558-6600",
      email: "howard@create-studio.tw",
      address: "台北市大同區迪化街一段66號3樓",
      website: "https://create-studio.example.com",
      lineId: "@howard_design",
      category: "合作夥伴",
      tags: "品牌設計、UI/UX、台北",
      note: "擅長企業識別與網站視覺，可共同提案。"
    },
    {
      id: "demo-4",
      name: "黃怡君",
      company: "永盛國際法律事務所",
      title: "合夥律師",
      mobile: "0988-112-233",
      phone: "(07) 336-5500",
      email: "yc.huang@yslaw.com.tw",
      address: "高雄市前鎮區中山二路260號15樓",
      website: "https://yslaw.example.com",
      lineId: "yslaw_huang",
      category: "重要人脈",
      tags: "法律顧問、高雄、商務合約",
      note: "企業常年法律顧問，熟悉軟體授權與智慧財產權。"
    }
  ];

  accessRequests = [
    {
      id: "alex.wang@gmail.com",
      email: "alex.wang@gmail.com",
      displayName: "Alex Wang",
      note: "王小明 - 業務部新進同仁",
      status: "pending",
      requestedAt: { toDate: () => new Date() }
    },
    {
      id: "claire.wu@gmail.com",
      email: "claire.wu@gmail.com",
      displayName: "Claire Wu",
      note: "吳佳玲 - 專案助理",
      status: "pending",
      requestedAt: { toDate: () => new Date(Date.now() - 3600 * 1000 * 3) }
    }
  ];

  allowedUsers = [
    {
      id: "sales.team@gmail.com",
      email: "sales.team@gmail.com",
      name: "業務團隊共用帳號",
      role: "member",
      enabled: true,
      addedBy: "katherine27638@gmail.com"
    },
    {
      id: "assistant.lin@gmail.com",
      email: "assistant.lin@gmail.com",
      name: "林秘書",
      role: "admin",
      enabled: true,
      addedBy: "katherine27638@gmail.com"
    }
  ];

  renderCategoryFilters();
  renderContacts();
  renderAdminRequests();
  renderAdminAllowed();
}

function initSetupBanner() {
  const needsSetup = SUPER_ADMIN_EMAILS.length === 0 || SUPER_ADMIN_EMAILS.includes(PLACEHOLDER_ADMIN);
  $("setupBanner").classList.toggle("hidden", !needsSetup);
}

function initTheme() {
  const raw = localStorage.getItem("bizcard_theme_v2") || localStorage.getItem("bizcard_theme") || "sketch-notebook";
  let theme = raw;
  if (raw === "light") theme = "sketch-notebook";
  else if (raw === "dark") theme = "sketch-chalkboard";
  if (!THEME_LABELS[theme]) theme = "sketch-notebook";
  applyTheme(theme, false);
}

function applyTheme(theme, notify = false) {
  const valid = THEME_LABELS[theme] ? theme : "sketch-notebook";
  document.documentElement.setAttribute("data-theme", valid);
  const select = $("themeSelect");
  if (select && select.value !== valid) select.value = valid;
  localStorage.setItem("bizcard_theme_v2", valid);
  if (notify) showToast(`已切換風格：${THEME_LABELS[valid]}`, "info");
}

/* ============================================================
 * 5. 事件綁定（全採事件監聽與委派，避免 inline onclick）
 * ============================================================ */
function bindEvents() {
  $("themeSelect").addEventListener("change", e => {
    applyTheme(e.target.value, true);
  });

  // 手機底部快捷導覽列互動
  $("mobileNav").addEventListener("click", e => {
    const btn = e.target.closest("[data-mnav]");
    if (!btn) return;
    const action = btn.dataset.mnav;
    if (action === "list") {
      $("listSection").scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (action === "ocr") {
      $("ocrDetails").open = true;
      $("editorSection").scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (action === "add") {
      clearForm();
      $("editorSection").scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => $("name").focus(), 320);
    } else if (action === "admin") {
      openAdminModal();
    } else if (action === "top") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  $("loginBtn").addEventListener("click", handleLogin);
  $("heroLoginBtn").addEventListener("click", handleLogin);

  $("logoutBtn").addEventListener("click", handleLogout);
  $("unauthLogoutBtn").addEventListener("click", handleLogout);
  $("pendingLogoutBtn").addEventListener("click", handleLogout);

  $("requestAccessBtn").addEventListener("click", handleRequestAccess);
  $("recheckAuthBtn").addEventListener("click", () => {
    if (currentUser) evaluateUserAccess(currentUser);
  });

  // 捲動與快速跳轉
  $("topBtn").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  $("bottomBtn").addEventListener("click", () => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }));
  $("jumpToEditorBtn").addEventListener("click", () => {
    clearForm();
    $("editorSection").scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => $("name").focus(), 300);
  });

  // 搜尋與排序
  $("searchInput").addEventListener("input", () => {
    $("clearSearchBtn").classList.toggle("hidden", !$("searchInput").value.trim());
    renderContacts();
  });
  $("clearSearchBtn").addEventListener("click", () => {
    $("searchInput").value = "";
    $("clearSearchBtn").classList.add("hidden");
    renderContacts();
  });
  $("sortSelect").addEventListener("change", renderContacts);

  // 分類篩選委派
  $("categoryFilters").addEventListener("click", e => {
    const btn = e.target.closest("button[data-cat]");
    if (!btn) return;
    activeCategory = btn.dataset.cat;
    renderCategoryFilters();
    renderContacts();
  });

  // 名片清單按鈕委派（編輯、刪除、vCard、複製）
  $("contactList").addEventListener("click", e => {
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;
    const { action, id, copy } = actionBtn.dataset;
    if (action === "edit") editContact(id);
    else if (action === "delete") deleteContact(id);
    else if (action === "vcard") exportVCard(id);
    else if (action === "copy" && copy) copyText(copy, "已複製到剪貼簿");
  });

  // 表單操作
  $("cardForm").addEventListener("submit", handleSaveCard);
  $("clearBtn").addEventListener("click", () => {
    clearForm();
    showToast("已清空表單欄位", "info");
  });
  $("cancelEditBtn").addEventListener("click", () => {
    clearForm();
    showToast("已取消編輯", "info");
  });

  // CSV 匯出
  $("exportBtn").addEventListener("click", handleExportCsv);

  // OCR 功能
  $("imageInput").addEventListener("change", handleImageSelect);
  $("ocrBtn").addEventListener("click", handleRunOcr);
  $("clearOcrBtn").addEventListener("click", clearOcrArea);
  $("parseBtn").addEventListener("click", () => {
    const raw = $("ocrText").value.trim();
    if (!raw) {
      showToast("請先進行 OCR 辨識或貼上名片文字", "warning");
      return;
    }
    fillForm(parseCardText(raw));
    showToast("已將文字智慧整理並帶入欄位，請核對後儲存", "success");
  });

  // 管理員權限視窗
  $("adminPanelBtn").addEventListener("click", openAdminModal);
  $("closeAdminModal").addEventListener("click", closeAdminModal);
  $("adminModal").addEventListener("click", e => {
    if (e.target === $("adminModal")) closeAdminModal();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !$("adminModal").classList.contains("hidden")) {
      closeAdminModal();
    }
  });

  $("tabRequests").addEventListener("click", () => switchAdminTab("requests"));
  $("tabAllowed").addEventListener("click", () => switchAdminTab("allowed"));
  $("addAllowedForm").addEventListener("submit", handleManualAddAllowed);

  $("requestsList").addEventListener("click", handleRequestListAction);
  $("allowedList").addEventListener("click", handleAllowedListAction);
}

/* ============================================================
 * 6. Google 認證與白名單存取控制
 * ============================================================ */
async function handleLogin() {
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") return;
    if (err.code === "auth/popup-blocked") {
      showToast("瀏覽器封鎖了登入彈窗，正在改用頁面跳轉登入...", "info");
      await signInWithRedirect(auth, provider);
      return;
    }
    console.error("Google 登入失敗:", err);
    if (err.code === "auth/unauthorized-domain") {
      showToast(`此網域（${window.location.hostname}）尚未加入 Firebase 授權網域，請至 Firebase Console → Authentication → Settings → Authorized domains 新增`, "error");
    } else if (err.code === "auth/operation-not-supported-in-this-environment") {
      showToast("目前環境不支援 Google 登入，請改用 https://（GitHub Pages）或 http://localhost 開啟", "error");
    } else {
      showToast(`登入失敗（${err.code || "未知錯誤"}）：${err.message || "請稍後再試"}`, "error");
    }
  }
}

getRedirectResult(auth).catch(err => {
  if (err && err.code) {
    console.error("Redirect 登入失敗:", err);
    showToast(`登入失敗（${err.code}）`, "error");
  }
});

async function handleLogout() {
  if (IS_LOCAL_DEMO) {
    window.location.href = "/";
    return;
  }
  try {
    stopAllListeners();
    resetStateOnLogout();
    await signOut(auth);
    showToast("已安全登出", "info");
  } catch (err) {
    console.error("登出失敗:", err);
    showToast("登出時發生錯誤", "error");
  }
}

onAuthStateChanged(auth, async user => {
  if (IS_LOCAL_DEMO) return;
  currentUser = user;
  if (!user) {
    stopAllListeners();
    resetStateOnLogout();
    showView("guest");
    return;
  }
  await evaluateUserAccess(user);
});

async function evaluateUserAccess(user) {
  stopAllListeners();
  contacts = [];
  allowedUsers = [];
  accessRequests = [];
  isAuthorized = false;
  currentRole = null;

  showView("checking");

  const email = normalizeEmail(user.email);
  updateHeaderForSignedInUser(user, "驗證中");

  // 1. 檢查最高管理員清單
  if (email && SUPER_ADMIN_EMAILS.includes(email) && email !== PLACEHOLDER_ADMIN) {
    isAuthorized = true;
    currentRole = "super_admin";
  } else if (email) {
    // 2. 查詢 Firestore 白名單 allowedUsers/{email}
    try {
      const snap = await getDoc(doc(db, "allowedUsers", email));
      if (snap.exists()) {
        const data = snap.data();
        if (data.enabled === true) {
          isAuthorized = true;
          currentRole = data.role === "admin" ? "admin" : "member";
        }
      }
    } catch (err) {
      console.warn("查詢授權名單失敗（若為未授權帳號屬正常現象）:", err.code || err.message);
      isAuthorized = false;
    }
  }

  if (isAuthorized) {
    const roleLabel = currentRole === "super_admin" ? "最高管理員" : currentRole === "admin" ? "管理員" : "授權成員";
    updateHeaderForSignedInUser(user, roleLabel);

    const isAdmin = currentRole === "super_admin" || currentRole === "admin";
    $("adminPanelBtn").classList.toggle("hidden", !isAdmin);
    $("mnavAdminBtn").classList.toggle("hidden", !isAdmin);

    showView("workspace");
    startListeningContacts();
    if (isAdmin) startListeningAdminData();
  } else {
    updateHeaderForSignedInUser(user, "尚未授權");
    $("adminPanelBtn").classList.add("hidden");
    $("mnavAdminBtn").classList.add("hidden");
    $("unauthEmail").textContent = email || "未知帳號";
    showView("unauthorized");
    await refreshUnauthorizedRequestStatus(email);
  }
}

function updateHeaderForSignedInUser(user, roleText) {
  const email = user.email || "";
  const initial = (user.displayName || email || "U").trim().charAt(0).toUpperCase();
  $("loginBtn").classList.add("hidden");
  $("logoutBtn").classList.remove("hidden");
  $("userPill").classList.remove("hidden");
  $("userAvatar").textContent = initial;
  $("userInfo").textContent = email;
  $("userRoleBadge").textContent = roleText;
}

function resetStateOnLogout() {
  currentUser = null;
  currentRole = null;
  isAuthorized = false;
  contacts = [];
  allowedUsers = [];
  accessRequests = [];
  activeCategory = "ALL";

  $("loginBtn").classList.remove("hidden");
  $("logoutBtn").classList.add("hidden");
  $("userPill").classList.add("hidden");
  $("adminPanelBtn").classList.add("hidden");
  $("mnavAdminBtn").classList.add("hidden");
  $("pendingBadge").classList.add("hidden");
  $("userInfo").textContent = "";
  $("userRoleBadge").textContent = "";
  $("searchInput").value = "";
  $("clearSearchBtn").classList.add("hidden");
  $("contactList").innerHTML = "";
  closeAdminModal();
  clearForm();
}

function showView(viewName) {
  $("guestView").classList.toggle("hidden", viewName !== "guest");
  $("checkingView").classList.toggle("hidden", viewName !== "checking");
  $("unauthorizedView").classList.toggle("hidden", viewName !== "unauthorized");
  $("appWorkspace").classList.toggle("hidden", viewName !== "workspace");
  $("floatBtns").classList.toggle("hidden", viewName !== "workspace");
  $("mobileNav").classList.toggle("hidden", viewName !== "workspace");
}

function stopAllListeners() {
  if (unsubContacts) { unsubContacts(); unsubContacts = null; }
  if (unsubAllowed) { unsubAllowed(); unsubAllowed = null; }
  if (unsubRequests) { unsubRequests(); unsubRequests = null; }
}

/* ============================================================
 * 7. 未授權使用者的權限申請流程
 * ============================================================ */
async function refreshUnauthorizedRequestStatus(email) {
  $("requestFormBox").classList.remove("hidden");
  $("requestPendingBox").classList.add("hidden");
  $("requestNote").value = "";

  if (!email) return;

  try {
    const snap = await getDoc(doc(db, "accessRequests", email));
    if (snap.exists()) {
      const data = snap.data();
      if (data.status === "pending") {
        $("requestFormBox").classList.add("hidden");
        $("requestPendingBox").classList.remove("hidden");
        $("pendingStatusText").textContent = "您的權限申請已送出，等待管理員審核中";
        $("pendingMetaText").textContent = data.note ? `申請說明：${data.note}` : "管理員核准後，點擊下方按鈕即可立即進入系統。";
      } else if (data.status === "rejected") {
        $("requestNote").value = data.note || "";
        showToast("您先前的申請未獲核准，若有需要可重新提交說明", "warning");
      }
    }
  } catch (err) {
    console.warn("讀取申請狀態失敗:", err.code || err.message);
  }
}

async function handleRequestAccess() {
  if (!currentUser || !currentUser.email) return;
  const email = normalizeEmail(currentUser.email);
  const note = $("requestNote").value.trim();
  const btn = $("requestAccessBtn");

  btn.disabled = true;
  try {
    await setDoc(doc(db, "accessRequests", email), {
      email,
      displayName: currentUser.displayName || "",
      note,
      status: "pending",
      requestedAt: serverTimestamp()
    });
    showToast("權限申請已送出！請通知管理員核准", "success");
    await refreshUnauthorizedRequestStatus(email);
  } catch (err) {
    console.error("送出申請失敗:", err);
    showToast("無法送出申請，請確認 Firestore 安全規則已正確發佈", "error");
  } finally {
    btn.disabled = false;
  }
}

/* ============================================================
 * 8. 管理員權限管理中心（核准 / 拒絕 / 白名單增刪停用）
 * ============================================================ */
function startListeningAdminData() {
  unsubRequests = onSnapshot(accessRequestsRef, snap => {
    accessRequests = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.requestedAt?.seconds || 0) - (a.requestedAt?.seconds || 0));
    renderAdminRequests();
  }, err => {
    console.error("監聽申請清單失敗:", err);
  });

  unsubAllowed = onSnapshot(allowedUsersRef, snap => {
    allowedUsers = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.email || a.id).localeCompare(b.email || b.id));
    renderAdminAllowed();
  }, err => {
    console.error("監聽授權名單失敗:", err);
  });
}

function openAdminModal() {
  $("adminModal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeAdminModal() {
  $("adminModal").classList.add("hidden");
  document.body.style.overflow = "";
}

function switchAdminTab(tab) {
  const isReq = tab === "requests";
  $("tabRequests").classList.toggle("active", isReq);
  $("tabAllowed").classList.toggle("active", !isReq);
  $("panelRequests").classList.toggle("hidden", !isReq);
  $("panelAllowed").classList.toggle("hidden", isReq);
}

function renderAdminRequests() {
  const pending = accessRequests.filter(r => r.status === "pending");
  $("tabRequestsCount").textContent = pending.length;
  $("pendingBadge").textContent = pending.length;
  $("pendingBadge").classList.toggle("hidden", pending.length === 0);

  if (!pending.length) {
    $("requestsList").innerHTML = `<p class="muted" style="text-align:center;padding:24px 0;">目前沒有待審核的權限申請。</p>`;
    return;
  }

  $("requestsList").innerHTML = pending.map(req => {
    const email = req.email || req.id;
    const timeText = req.requestedAt?.toDate ? formatDateTime(req.requestedAt.toDate()) : "剛剛";
    return `
      <div class="admin-item">
        <div class="admin-item-info">
          <div class="admin-item-email">${esc(email)}</div>
          <div class="admin-item-meta">
            ${req.displayName ? `Google 名稱：${esc(req.displayName)} ・ ` : ""}
            ${req.note ? `說明：${esc(req.note)} ・ ` : ""}
            申請時間：${esc(timeText)}
          </div>
        </div>
        <div class="admin-item-actions">
          <button class="btn btn-emerald btn-sm" type="button" data-req-action="approve-member" data-email="${esc(email)}">核准成員</button>
          <button class="btn btn-outline btn-sm" type="button" data-req-action="approve-admin" data-email="${esc(email)}">核准管理員</button>
          <button class="btn btn-danger-soft btn-sm" type="button" data-req-action="reject" data-email="${esc(email)}">拒絕</button>
        </div>
      </div>
    `;
  }).join("");
}

function renderAdminAllowed() {
  const superAdmins = SUPER_ADMIN_EMAILS.filter(e => e && e !== PLACEHOLDER_ADMIN);
  const dynamicList = allowedUsers.filter(u => !superAdmins.includes(normalizeEmail(u.email || u.id)));
  const totalCount = superAdmins.length + dynamicList.filter(u => u.enabled).length;
  $("tabAllowedCount").textContent = totalCount;

  const superHtml = superAdmins.map(email => `
    <div class="admin-item">
      <div class="admin-item-info">
        <div class="admin-item-email">
          ${esc(email)}
          <span class="status-pill status-admin">最高管理員</span>
        </div>
        <div class="admin-item-meta">由系統程式碼與安全規則永久授權，不可從介面移除</div>
      </div>
    </div>
  `).join("");

  const dynamicHtml = dynamicList.map(u => {
    const email = normalizeEmail(u.email || u.id);
    const isAdmin = u.role === "admin";
    const isEnabled = u.enabled === true;
    const isSelf = currentUser && normalizeEmail(currentUser.email) === email;

    return `
      <div class="admin-item">
        <div class="admin-item-info">
          <div class="admin-item-email">
            ${esc(email)}
            ${!isEnabled
              ? `<span class="status-pill status-disabled">已停用</span>`
              : isAdmin
                ? `<span class="status-pill status-admin">管理員</span>`
                : `<span class="status-pill status-member">一般成員</span>`}
          </div>
          <div class="admin-item-meta">
            ${u.name ? `備註：${esc(u.name)} ・ ` : ""}
            授權人：${esc(u.addedBy || "系統")}
          </div>
        </div>
        <div class="admin-item-actions">
          ${isSelf ? `<span class="muted">目前帳號</span>` : `
            <button class="btn btn-outline btn-sm" type="button" data-allow-action="toggle-role" data-email="${esc(email)}">
              設為${isAdmin ? "成員" : "管理員"}
            </button>
            <button class="btn btn-outline btn-sm" type="button" data-allow-action="toggle-enable" data-email="${esc(email)}">
              ${isEnabled ? "停用" : "啟用"}
            </button>
            <button class="btn btn-danger-soft btn-sm" type="button" data-allow-action="remove" data-email="${esc(email)}">移除</button>
          `}
        </div>
      </div>
    `;
  }).join("");

  $("allowedList").innerHTML = (superHtml + dynamicHtml) || `<p class="muted" style="text-align:center;padding:24px 0;">尚無授權名單。</p>`;
}

async function handleRequestListAction(e) {
  const btn = e.target.closest("[data-req-action]");
  if (!btn) return;

  const action = btn.dataset.reqAction;
  const email = normalizeEmail(btn.dataset.email);
  const reqObj = accessRequests.find(r => normalizeEmail(r.email || r.id) === email);
  const adminEmail = normalizeEmail(currentUser?.email);

  btn.disabled = true;
  if (IS_LOCAL_DEMO) {
    if (action === "approve-member" || action === "approve-admin") {
      const role = action === "approve-admin" ? "admin" : "member";
      allowedUsers = allowedUsers.filter(u => normalizeEmail(u.email || u.id) !== email);
      allowedUsers.push({
        id: email,
        email,
        name: reqObj?.note || reqObj?.displayName || "",
        role,
        enabled: true,
        addedBy: adminEmail
      });
      if (reqObj) reqObj.status = "approved";
      renderAdminRequests();
      renderAdminAllowed();
      showToast(`（展示）已核准 ${email}（${role === "admin" ? "管理員" : "一般成員"}）`, "success");
    } else if (action === "reject") {
      if (reqObj) reqObj.status = "rejected";
      renderAdminRequests();
      showToast(`（展示）已拒絕 ${email} 的申請`, "info");
    }
    return;
  }

  try {
    if (action === "approve-member" || action === "approve-admin") {
      const role = action === "approve-admin" ? "admin" : "member";
      await setDoc(doc(db, "allowedUsers", email), {
        email,
        name: reqObj?.note || reqObj?.displayName || "",
        role,
        enabled: true,
        addedAt: serverTimestamp(),
        addedBy: adminEmail
      });
      await updateDoc(doc(db, "accessRequests", email), {
        status: "approved",
        reviewedAt: serverTimestamp(),
        reviewedBy: adminEmail
      });
      showToast(`已核准 ${email}（${role === "admin" ? "管理員" : "一般成員"}）`, "success");
    } else if (action === "reject") {
      await updateDoc(doc(db, "accessRequests", email), {
        status: "rejected",
        reviewedAt: serverTimestamp(),
        reviewedBy: adminEmail
      });
      showToast(`已拒絕 ${email} 的申請`, "info");
    }
  } catch (err) {
    console.error("審核操作失敗:", err);
    showToast(`審核失敗：${err.message || "權限不足"}`, "error");
    btn.disabled = false;
  }
}

async function handleManualAddAllowed(e) {
  e.preventDefault();
  const email = normalizeEmail($("newAllowedEmail").value);
  const name = $("newAllowedName").value.trim();
  const role = $("newAllowedRole").value;

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast("請輸入有效的 Google Email 格式", "warning");
    return;
  }

  if (IS_LOCAL_DEMO) {
    allowedUsers = allowedUsers.filter(u => normalizeEmail(u.email || u.id) !== email);
    allowedUsers.push({
      id: email,
      email,
      name,
      role,
      enabled: true,
      addedBy: normalizeEmail(currentUser?.email)
    });
    $("addAllowedForm").reset();
    renderAdminAllowed();
    showToast(`（展示）已加入授權名單：${email}`, "success");
    return;
  }

  try {
    await setDoc(doc(db, "allowedUsers", email), {
      email,
      name,
      role,
      enabled: true,
      addedAt: serverTimestamp(),
      addedBy: normalizeEmail(currentUser?.email)
    });
    $("addAllowedForm").reset();
    showToast(`已加入授權名單：${email}`, "success");
  } catch (err) {
    console.error("新增授權失敗:", err);
    showToast(`新增失敗：${err.message || "請檢查安全規則"}`, "error");
  }
}

async function handleAllowedListAction(e) {
  const btn = e.target.closest("[data-allow-action]");
  if (!btn) return;

  const action = btn.dataset.allowAction;
  const email = normalizeEmail(btn.dataset.email);
  const target = allowedUsers.find(u => normalizeEmail(u.email || u.id) === email);
  if (!target) return;

  if (IS_LOCAL_DEMO) {
    if (action === "toggle-role") {
      target.role = target.role === "admin" ? "member" : "admin";
      renderAdminAllowed();
      showToast(`（展示）已將 ${email} 變更為${target.role === "admin" ? "管理員" : "一般成員"}`, "success");
    } else if (action === "toggle-enable") {
      target.enabled = !target.enabled;
      renderAdminAllowed();
      showToast(`（展示）已${target.enabled ? "重新啟用" : "停用"} ${email}`, "info");
    } else if (action === "remove") {
      if (!confirm(`確定要移除 ${email} 的授權嗎？`)) return;
      allowedUsers = allowedUsers.filter(u => normalizeEmail(u.email || u.id) !== email);
      renderAdminAllowed();
      showToast(`（展示）已移除 ${email} 的授權`, "info");
    }
    return;
  }

  btn.disabled = true;
  try {
    if (action === "toggle-role") {
      const nextRole = target.role === "admin" ? "member" : "admin";
      await updateDoc(doc(db, "allowedUsers", email), { role: nextRole });
      showToast(`已將 ${email} 變更為${nextRole === "admin" ? "管理員" : "一般成員"}`, "success");
    } else if (action === "toggle-enable") {
      const nextEnabled = !target.enabled;
      await updateDoc(doc(db, "allowedUsers", email), { enabled: nextEnabled });
      showToast(`已${nextEnabled ? "重新啟用" : "停用"} ${email} 的存取權限`, "info");
    } else if (action === "remove") {
      if (!confirm(`確定要移除 ${email} 的授權嗎？移除後該帳號將無法存取名片資料。`)) {
        btn.disabled = false;
        return;
      }
      await deleteDoc(doc(db, "allowedUsers", email));
      showToast(`已移除 ${email} 的存取授權`, "info");
    }
  } catch (err) {
    console.error("更新授權失敗:", err);
    showToast(`操作失敗：${err.message}`, "error");
    btn.disabled = false;
  }
}

/* ============================================================
 * 9. 名片即時監聽、篩選、排序與卡片渲染
 * ============================================================ */
function startListeningContacts() {
  const q = query(contactsRef, orderBy("updatedAt", "desc"));
  unsubContacts = onSnapshot(q, snap => {
    contacts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderCategoryFilters();
    renderContacts();
  }, err => {
    console.error("讀取名片資料失敗:", err);
    if (err.code === "permission-denied") {
      showToast("Firestore 拒絕讀取：請確認已發佈 firestore.rules 且您的帳號位於授權名單內", "error");
    } else {
      showToast("無法連線至名片資料庫，請稍後重試", "error");
    }
  });
}

function getFilteredContacts() {
  const kw = $("searchInput").value.trim().toLowerCase();
  const sortMode = $("sortSelect").value;

  const filtered = contacts.filter(c => {
    if (activeCategory !== "ALL") {
      const cat = (c.category || "未分類").trim() || "未分類";
      if (cat !== activeCategory) return false;
    }
    if (!kw) return true;
    return [
      c.name, c.company, c.title, c.mobile, c.phone,
      c.email, c.address, c.website, c.lineId, c.category, c.tags, c.note
    ].join(" ").toLowerCase().includes(kw);
  });

  if (sortMode === "nameAsc") {
    filtered.sort((a, b) => (a.name || "").localeCompare(b.name || "", "zh-Hant"));
  } else if (sortMode === "companyAsc") {
    filtered.sort((a, b) => (a.company || "").localeCompare(b.company || "", "zh-Hant"));
  }

  return filtered;
}

function renderCategoryFilters() {
  const counts = new Map();
  contacts.forEach(c => {
    const cat = (c.category || "").trim() || "未分類";
    counts.set(cat, (counts.get(cat) || 0) + 1);
  });

  if (activeCategory !== "ALL" && !counts.has(activeCategory)) {
    activeCategory = "ALL";
  }

  const pills = [
    `<button type="button" class="pill ${activeCategory === "ALL" ? "active" : ""}" data-cat="ALL">全部 (${contacts.length})</button>`
  ];

  Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .forEach(([cat, count]) => {
      pills.push(
        `<button type="button" class="pill ${activeCategory === cat ? "active" : ""}" data-cat="${esc(cat)}">${esc(cat)} (${count})</button>`
      );
    });

  $("categoryFilters").innerHTML = pills.join("");
  $("statTotal").textContent = contacts.length;
  $("statCategories").textContent = counts.size;
}

function renderContacts() {
  if (!isAuthorized) {
    $("contactList").innerHTML = "";
    return;
  }

  const list = getFilteredContacts();
  $("statFiltered").textContent = list.length;

  if (!list.length) {
    $("contactList").innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 96 86" width="84" height="76" fill="none">
          <path d="M14 22C34 19 62 20 82 22C84 39 83 56 81 69C60 71 34 70 13 68C11 54 12 38 14 22Z" fill="#fef08a" stroke="currentColor" stroke-width="2.6" stroke-dasharray="6 4" stroke-linejoin="round"/>
          <circle cx="34" cy="42" r="7" fill="#fda4af" stroke="currentColor" stroke-width="2.4"/>
          <path d="M23 58C24.5 52.5 29 50 34 50C39 50 43.5 52.5 45 58" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
          <path d="M51 38C59 37.5 67 38 73 38" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
          <path d="M51 48C58 48.5 64 47.5 69 48" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
          <path d="M79 8L81 13L86 14.5L81 16L79 21L77 16L72 14.5L77 13Z" fill="#facc15" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        </svg>
        <h3>${contacts.length ? "找不到符合條件的名片" : "目前還沒有名片資料"}</h3>
        <p class="muted">${contacts.length ? "試試看調整搜尋關鍵字或切換分類篩選。" : "從左側表單手動新增，或展開 OCR 區塊掃描第一張名片！"}</p>
      </div>
    `;
    return;
  }

  $("contactList").innerHTML = list.map(c => buildContactCardHtml(c)).join("");
}

function buildContactCardHtml(c) {
  const displayName = (c.name || "").trim() || "未命名";
  const subParts = [c.company, c.title].map(v => (v || "").trim()).filter(Boolean);
  const initial = (displayName !== "未命名" ? displayName : (c.company || "名")).charAt(0).toUpperCase();
  const accent = pickAccent(c.id || displayName);
  const safeUrl = sanitizeUrl(c.website);

  const infoRows = [];
  if (c.mobile) {
    infoRows.push(`
      <div class="info-row">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="2" width="12" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>
        <a class="info-link" href="tel:${esc(c.mobile.replace(/[^\d+#*]/g, ""))}">${esc(c.mobile)}</a>
      </div>
    `);
  }
  if (c.phone) {
    infoRows.push(`
      <div class="info-row">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.362 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.338 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
        <a class="info-link" href="tel:${esc(c.phone.replace(/[^\d+#*]/g, ""))}">${esc(c.phone)}</a>
      </div>
    `);
  }
  if (c.email) {
    infoRows.push(`
      <div class="info-row">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
        <a class="info-link" href="mailto:${esc(c.email)}">${esc(c.email)}</a>
      </div>
    `);
  }
  if (c.lineId) {
    infoRows.push(`
      <div class="info-row">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
        <span>LINE: ${esc(c.lineId)} <button type="button" class="copy-inline" data-action="copy" data-copy="${esc(c.lineId)}">複製</button></span>
      </div>
    `);
  }
  if (c.website) {
    infoRows.push(`
      <div class="info-row">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        ${safeUrl
          ? `<a class="info-link" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.website)}</a>`
          : `<span>${esc(c.website)}</span>`}
      </div>
    `);
  }
  if (c.address) {
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}`;
    infoRows.push(`
      <div class="info-row">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        <a class="info-link" href="${mapsUrl}" target="_blank" rel="noopener noreferrer">${esc(c.address)}</a>
      </div>
    `);
  }

  const tags = (c.tags || "")
    .split(/[、,，#]+/)
    .map(t => t.trim())
    .filter(Boolean);

  return `
    <article class="card" style="--card-accent: ${accent}">
      <div class="card-head">
        <div class="card-avatar">${esc(initial)}</div>
        <div class="card-title-group">
          <div class="card-name-row">
            <h3>${esc(displayName)}</h3>
            ${c.category ? `<span class="category-chip">${esc(c.category)}</span>` : ""}
          </div>
          ${subParts.length ? `<p class="card-sub">${esc(subParts.join("｜"))}</p>` : ""}
        </div>
      </div>

      <div class="card-details">
        ${infoRows.join("") || `<p class="muted">尚無聯絡方式</p>`}
      </div>

      ${tags.length ? `<div class="card-tags">${tags.map(t => `<span class="tag-chip">#${esc(t)}</span>`).join("")}</div>` : ""}
      ${c.note ? `<div class="card-note">${esc(c.note)}</div>` : ""}

      <div class="card-actions">
        <button class="btn btn-outline btn-sm" type="button" data-action="vcard" data-id="${esc(c.id)}" title="下載並匯入手機通訊錄">vCard</button>
        <button class="btn btn-outline btn-sm" type="button" data-action="edit" data-id="${esc(c.id)}">編輯</button>
        <button class="btn btn-danger-soft btn-sm" type="button" data-action="delete" data-id="${esc(c.id)}">刪除</button>
      </div>
    </article>
  `;
}

/* ============================================================
 * 10. 名片新增、編輯與刪除（修復捲動方向與補齊錯誤處理）
 * ============================================================ */
function editContact(id) {
  const c = contacts.find(x => x.id === id);
  if (!c) return;

  $("editingId").value = id;
  ["name", "company", "title", "mobile", "phone", "email", "address", "website", "lineId", "category", "tags", "note"]
    .forEach(k => { $(k).value = c[k] || ""; });

  $("formTitle").textContent = "編輯名片";
  $("editModeBadge").classList.remove("hidden");
  $("cancelEditBtn").classList.remove("hidden");
  $("editorSection").classList.add("is-editing");

  // 修復原本誤捲動到 top:0 的 Bug，改為精準捲動至編輯表單區
  $("editorSection").scrollIntoView({ behavior: "smooth", block: "start" });
  setTimeout(() => $("name").focus(), 300);
}

async function deleteContact(id) {
  const target = contacts.find(x => x.id === id);
  const label = target?.name || target?.company || "這筆名片";
  if (!confirm(`確定要刪除「${label}」嗎？此操作無法復原。`)) return;

  if (IS_LOCAL_DEMO) {
    contacts = contacts.filter(x => x.id !== id);
    if ($("editingId").value === id) clearForm();
    renderCategoryFilters();
    renderContacts();
    showToast("（展示）名片已刪除", "info");
    return;
  }

  try {
    await deleteDoc(doc(db, "contacts", id));
    if ($("editingId").value === id) clearForm();
    showToast("名片已刪除", "info");
  } catch (err) {
    console.error("刪除失敗:", err);
    showToast(`刪除失敗：${err.message || "權限不足"}`, "error");
  }
}

async function handleSaveCard(e) {
  e.preventDefault();
  if (!currentUser || !isAuthorized) {
    showToast("您尚未獲得授權，無法儲存資料", "error");
    return;
  }

  const name = $("name").value.trim();
  const company = $("company").value.trim();
  if (!name && !company) {
    showToast("請至少填寫「姓名」或「公司名稱」", "warning");
    $("name").focus();
    return;
  }

  const data = {
    name,
    company,
    title: $("title").value.trim(),
    mobile: $("mobile").value.trim(),
    phone: $("phone").value.trim(),
    email: $("email").value.trim(),
    address: $("address").value.trim(),
    website: $("website").value.trim(),
    lineId: $("lineId").value.trim(),
    category: $("category").value.trim(),
    tags: $("tags").value.trim(),
    note: $("note").value.trim(),
    updatedAt: serverTimestamp(),
    updatedBy: normalizeEmail(currentUser.email)
  };

  const submitBtn = $("submitBtn");
  submitBtn.disabled = true;

  if (IS_LOCAL_DEMO) {
    const editingId = $("editingId").value;
    if (editingId) {
      contacts = contacts.map(c => (c.id === editingId ? { ...c, ...data, id: editingId } : c));
      showToast("（展示）名片資料已更新", "success");
    } else {
      contacts.unshift({ ...data, id: `demo-${Date.now()}` });
      showToast("（展示）已成功新增名片", "success");
    }
    clearForm();
    renderCategoryFilters();
    renderContacts();
    submitBtn.disabled = false;
    return;
  }

  try {
    const editingId = $("editingId").value;
    if (editingId) {
      await updateDoc(doc(db, "contacts", editingId), data);
      showToast("名片資料已更新", "success");
    } else {
      data.createdAt = serverTimestamp();
      data.createdBy = normalizeEmail(currentUser.email);
      await addDoc(contactsRef, data);
      showToast("已成功新增名片", "success");
    }
    clearForm();
  } catch (err) {
    console.error("儲存失敗:", err);
    showToast(`儲存失敗：${err.message || "請檢查網路或安全規則"}`, "error");
  } finally {
    submitBtn.disabled = false;
  }
}

function clearForm() {
  $("cardForm").reset();
  $("editingId").value = "";
  $("formTitle").textContent = "新增名片";
  $("editModeBadge").classList.add("hidden");
  $("cancelEditBtn").classList.add("hidden");
  $("editorSection").classList.remove("is-editing");
  clearOcrArea();
}

/* ============================================================
 * 11. CSV 匯出與單張 vCard (.vcf) 匯出
 * ============================================================ */
function handleExportCsv() {
  if (!isAuthorized) {
    showToast("未授權狀態無法匯出資料", "error");
    return;
  }

  const list = getFilteredContacts();
  if (!list.length) {
    showToast("目前沒有可匯出的名片資料", "warning");
    return;
  }

  const headers = ["姓名", "公司", "職稱", "手機", "公司電話", "Email", "地址", "網站", "LINE ID", "分類", "標籤", "備註"];
  const rows = list.map(c => [
    c.name || "",
    c.company || "",
    c.title || "",
    c.mobile || "",
    c.phone || "",
    c.email || "",
    c.address || "",
    c.website || "",
    c.lineId || "",
    c.category || "",
    c.tags || "",
    c.note || ""
  ]);

  const csv = [headers, ...rows]
    .map(row => row.map(v => `"${String(v).replaceAll('"', '""')}"`).join(","))
    .join("\r\n");

  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `名片資料_${dateTag}.csv`);
  showToast(`已匯出 ${list.length} 筆名片 CSV`, "success");
}

function exportVCard(id) {
  const c = contacts.find(x => x.id === id);
  if (!c) return;

  const escVcf = v => String(v || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${escVcf(c.name || c.company || "未命名")}`,
    `N:;${escVcf(c.name || "")};;;`
  ];
  if (c.company) lines.push(`ORG:${escVcf(c.company)}`);
  if (c.title) lines.push(`TITLE:${escVcf(c.title)}`);
  if (c.mobile) lines.push(`TEL;TYPE=CELL:${c.mobile}`);
  if (c.phone) lines.push(`TEL;TYPE=WORK,VOICE:${c.phone}`);
  if (c.email) lines.push(`EMAIL;TYPE=WORK:${c.email}`);
  if (c.website) lines.push(`URL:${sanitizeUrl(c.website) || c.website}`);
  if (c.address) lines.push(`ADR;TYPE=WORK:;;${escVcf(c.address)};;;;`);

  const noteParts = [];
  if (c.lineId) noteParts.push(`LINE ID: ${c.lineId}`);
  if (c.category) noteParts.push(`分類: ${c.category}`);
  if (c.tags) noteParts.push(`標籤: ${c.tags}`);
  if (c.note) noteParts.push(c.note);
  if (noteParts.length) lines.push(`NOTE:${escVcf(noteParts.join(" / "))}`);

  lines.push("END:VCARD");

  const blob = new Blob([lines.join("\r\n")], { type: "text/vcard;charset=utf-8;" });
  const filename = `${(c.name || c.company || "contact").replace(/[\\/:*?"<>|]/g, "_")}.vcf`;
  triggerDownload(blob, filename);
  showToast("已下載 vCard，可直接匯入手機通訊錄", "success");
}

/* ============================================================
 * 12. 升級版 OCR 辨識與欄位智慧解析（區分手機、市話、排除傳真）
 * ============================================================ */
function handleImageSelect() {
  const file = $("imageInput").files[0];
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }

  if (!file) {
    $("uploadFileName").textContent = "點擊選擇或拍攝名片圖片";
    $("imagePreviewWrap").classList.add("hidden");
    return;
  }

  $("uploadFileName").textContent = file.name;
  previewObjectUrl = URL.createObjectURL(file);
  $("imagePreview").src = previewObjectUrl;
  $("imagePreviewWrap").classList.remove("hidden");
}

function clearOcrArea() {
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
  $("imageInput").value = "";
  $("uploadFileName").textContent = "點擊選擇或拍攝名片圖片";
  $("imagePreviewWrap").classList.add("hidden");
  $("ocrProgressWrap").classList.add("hidden");
  $("ocrProgressBar").style.width = "0%";
  $("ocrStatus").textContent = "";
  $("ocrText").value = "";
}

async function handleRunOcr() {
  const file = $("imageInput").files[0];
  if (!file) {
    showToast("請先選擇或拍攝名片圖片", "warning");
    return;
  }
  if (typeof Tesseract === "undefined") {
    showToast("OCR 引擎尚在載入中，請稍候再試", "warning");
    return;
  }

  const ocrBtn = $("ocrBtn");
  ocrBtn.disabled = true;
  $("ocrProgressWrap").classList.remove("hidden");
  $("ocrProgressBar").style.width = "5%";
  $("ocrStatus").textContent = "正在載入辨識模型...";

  try {
    const result = await Tesseract.recognize(file, "chi_tra+eng", {
      logger: m => {
        if (m.status === "recognizing text") {
          const pct = Math.round((m.progress || 0) * 100);
          $("ocrProgressBar").style.width = `${pct}%`;
          $("ocrStatus").textContent = `OCR 辨識中... ${pct}%`;
        }
      }
    });
    $("ocrProgressBar").style.width = "100%";
    $("ocrText").value = (result.data.text || "").trim();
    $("ocrStatus").textContent = "辨識完成！請點擊下方「智慧整理並帶入欄位」";
    showToast("OCR 辨識完成", "success");
  } catch (err) {
    console.error("OCR 失敗:", err);
    $("ocrStatus").textContent = "OCR 辨識失敗，可改用手機內建文字擷取後貼上。";
    showToast("OCR 辨識失敗", "error");
  } finally {
    ocrBtn.disabled = false;
  }
}

function parseCardText(text) {
  const raw = text || "";
  const lines = raw.split(/\r?\n+/).map(x => x.trim()).filter(Boolean);

  const email = matchFirst(raw, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);

  // 避免把 Email 網域誤判成網站
  const rawWithoutEmail = email ? raw.replaceAll(email, " ") : raw;
  const website = matchFirst(rawWithoutEmail, /(https?:\/\/[^\s]+|www\.[A-Za-z0-9.-]+\.[A-Za-z]{2,}[^\s]*)/i);

  let lineId = "";
  const lm = raw.match(/(?:LINE\s*ID|LINE|Line|line)[:：\s]*([@A-Za-z0-9_.-]{3,})/);
  if (lm) lineId = lm[1].trim();

  // 區分台灣手機（09xx 或 +886 9xx）與公司電話（排除傳真 FAX 行）
  let mobile = "";
  let phone = "";
  const mobileRegex = /(?:\+?886[-\s]?9\d{2}[-\s]?\d{3}[-\s]?\d{3}|09\d{2}[-\s]?\d{3}[-\s]?\d{3})/;
  const generalPhoneRegex = /((?:\+?\d|\(\d{2,4}\))[\d\s\-()#]{6,}\d)/;

  const mobileMatch = raw.match(mobileRegex);
  if (mobileMatch) mobile = mobileMatch[0].trim();

  for (const line of lines) {
    if (/fax|傳真/i.test(line)) continue;
    const candidate = line.replace(mobileRegex, "").trim();
    const pm = candidate.match(generalPhoneRegex);
    if (pm) {
      const cleaned = pm[0].trim();
      if (cleaned !== mobile) {
        phone = cleaned;
        break;
      }
    }
  }

  let company = "";
  let title = "";
  let address = "";
  let name = "";

  const companyWords = ["公司", "股份", "有限", "企業", "科技", "實業", "商行", "工作室", "集團", "事務所", "協會", "銀行", "醫院", "Co.,", "Ltd", "Inc."];
  const titleWords = ["經理", "主任", "專員", "業務", "總監", "負責人", "設計師", "工程師", "執行長", "顧問", "副總", "協理", "處長", "部長", "課長", "組長", "秘書", "特助", "董事長", "總經理", "CEO", "CTO", "CFO", "Manager", "Director"];
  const addressWords = ["市", "縣", "區", "鄉", "鎮", "路", "街", "巷", "弄", "號", "樓", "F"];

  for (const line of lines) {
    if (companyWords.some(w => line.includes(w))) {
      company = line;
      break;
    }
  }

  for (const line of lines) {
    if (line === company) continue;
    if (titleWords.some(w => line.includes(w))) {
      title = line;
      break;
    }
  }

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line === company) continue;
    const hitCount = addressWords.filter(w => line.includes(w)).length;
    if (hitCount >= 2 || (line.length >= 8 && ["路", "街", "號", "樓"].some(w => line.includes(w)))) {
      address = line;
      break;
    }
  }

  // 尋找最可能是「姓名」的行（排除已識別的公司、地址、聯絡資訊）
  const used = new Set([company, title, address].filter(Boolean));
  for (const line of lines) {
    if (used.has(line)) continue;
    if (/@|http|www\.|line|tel|fax|電話|手機|傳真|統編|\d{4,}/i.test(line)) continue;
    if (line.length >= 2 && line.length <= 20) {
      name = line;
      break;
    }
  }
  if (!name && lines.length) name = lines[0];

  return { name, company, title, mobile, phone, email, address, website, lineId };
}

function fillForm(d) {
  ["name", "company", "title", "mobile", "phone", "email", "address", "website", "lineId"]
    .forEach(k => {
      if (d[k]) $(k).value = d[k];
    });
}

/* ============================================================
 * 13. 工具函式
 * ============================================================ */
function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function matchFirst(text, regex) {
  const m = String(text || "").match(regex);
  return m ? m[0].trim() : "";
}

function sanitizeUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

function pickAccent(seed) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash) + seed.charCodeAt(i);
    hash |= 0;
  }
  return CARD_ACCENTS[Math.abs(hash) % CARD_ACCENTS.length];
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg || "已複製", "success");
  } catch {
    showToast("瀏覽器不支援自動複製，請手動選取", "warning");
  }
}

function formatDateTime(date) {
  return date.toLocaleString("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function showToast(message, type = "info") {
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = message;
  $("toastContainer").appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateX(18px)";
    el.style.transition = "all 0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

function esc(v) {
  return String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
