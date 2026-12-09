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
let cropImg = null;
let cropRotation = 0; // 0 | 90 | 180 | 270
let cropFineAngle = 0; // -15 ~ +15 微調角度
let cropBaseCache = null; // 旋轉後底圖快取（避免拖曳裁切框時每次重建全解析度畫布）
let cropBaseKey = "";
const CROP_SOURCE_MAX_SIDE = 2400; // 原始照片先縮到長邊 2400px，iPhone 1200 萬畫素照片不再吃爆記憶體
const PADDLE_MAX_SIDE = 1280; // PaddleOCR 偵測模型最佳輸入長邊（官方預設 960，名片取 1280 兼顧小字）
let cropRect = { x: 0.12, y: 0.22, w: 0.76, h: 0.56 };
let cropDrag = null;

// HTML5 相機、PaddleOCR ONNX、OpenCC 與 Tesseract Worker 快取狀態
let cameraStream = null;
let cameraFacing = "environment";
let cachedOcrWorker = null;
let cachedOcrKey = "";
let cachedPaddleOcr = null;
let cachedOpenCcToTw = null;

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
    $("editorSection").scrollTo({ top: 0, behavior: "smooth" });
    if (window.innerWidth < 1040) {
      $("editorSection").scrollIntoView({ behavior: "smooth", block: "start" });
    }
    setTimeout(() => $("name").focus(), 260);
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

  // OCR 功能、相機對框直拍與限框裁切互動
  $("imageInput").addEventListener("change", handleImageSelect);
  $("openCameraBtn").addEventListener("click", openCameraModal);
  $("closeCameraModal").addEventListener("click", closeCameraModal);
  $("cameraModal").addEventListener("click", e => {
    if (e.target === $("cameraModal")) closeCameraModal();
  });
  $("switchCameraBtn").addEventListener("click", switchCameraFacing);
  $("capturePhotoBtn").addEventListener("click", captureCameraFrame);

  $("rotateCropBtn").addEventListener("click", () => {
    if (!cropImg) return;
    cropRotation = (cropRotation + 90) % 360;
    resetCropBoxToCard();
    drawCropCanvas();
  });
  $("resetCropBtn").addEventListener("click", () => {
    if (!cropImg) return;
    resetCropBoxToCard();
    drawCropCanvas();
  });
  $("fullCropBtn").addEventListener("click", () => {
    if (!cropImg) return;
    cropRect = { x: 0.01, y: 0.01, w: 0.98, h: 0.98 };
    drawCropCanvas();
  });
  $("fineAngleInput").addEventListener("input", e => {
    cropFineAngle = parseFloat(e.target.value) || 0;
    $("fineAngleLabel").textContent = `${cropFineAngle}°`;
    drawCropCanvas();
  });
  $("resetAngleBtn").addEventListener("click", () => {
    cropFineAngle = 0;
    $("fineAngleInput").value = "0";
    $("fineAngleLabel").textContent = "0°";
    drawCropCanvas();
  });
  initCropCanvasEvents();

  $("ocrEngineMode").addEventListener("change", () => {
    const isTess = $("ocrEngineMode").value === "tesseract";
    $("tesseractModelWrap").classList.toggle("hidden", !isTess);
  });

  $("ocrBtn").addEventListener("click", handleRunOcr);
  $("clearOcrBtn").addEventListener("click", clearOcrArea);
  $("clearPasteBtn").addEventListener("click", () => {
    $("ocrText").value = "";
    $("ocrText").focus();
  });
  $("pasteAndParseBtn").addEventListener("click", handlePasteAndParse);
  $("parseBtn").addEventListener("click", () => {
    const raw = $("ocrText").value.trim();
    if (!raw) {
      showToast("請先貼上名片文字（例如從 iPhone 原況文字或 Google 智慧鏡頭複製）", "warning");
      $("ocrText").focus();
      return;
    }
    const cleaned = cleanOcrText(raw);
    $("ocrText").value = cleaned;
    const count = fillForm(parseCardText(cleaned));
    showToast(count ? `已智慧整理並填入 ${count} 個欄位，請核對後儲存` : "未能識別出標準欄位，請手動確認", count ? "success" : "warning");
  });

  // 管理員權限視窗
  $("adminPanelBtn").addEventListener("click", openAdminModal);
  $("closeAdminModal").addEventListener("click", closeAdminModal);
  $("adminModal").addEventListener("click", e => {
    if (e.target === $("adminModal")) closeAdminModal();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (!$("adminModal").classList.contains("hidden")) closeAdminModal();
      if (!$("cameraModal").classList.contains("hidden")) closeCameraModal();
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

  // 桌機雙欄時將左側編輯面板捲回頂部；手機單欄時平滑捲動至編輯表單區
  $("editorSection").scrollTo({ top: 0, behavior: "smooth" });
  if (window.innerWidth < 1040) {
    $("editorSection").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  setTimeout(() => $("name").focus(), 260);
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
 * 12. 升級版 OCR 辨識（限框裁切＋旋轉＋Canvas 強化）與欄位智慧解析
 * ============================================================ */
function resetCropBoxToCard() {
  if (!cropImg) {
    cropRect = { x: 0.12, y: 0.22, w: 0.76, h: 0.56 };
    return;
  }
  const rotatedW = cropRotation % 180 === 0 ? cropImg.naturalWidth : cropImg.naturalHeight;
  const rotatedH = cropRotation % 180 === 0 ? cropImg.naturalHeight : cropImg.naturalWidth;
  // 預設以台灣標準名片比例（約 9 : 5.4 = 1.667）置中框選
  const targetAspect = 1.667;
  let w = 0.8;
  let h = (w * rotatedW) / (targetAspect * rotatedH);
  if (h > 0.78) {
    h = 0.78;
    w = (h * rotatedH * targetAspect) / rotatedW;
  }
  w = Math.min(0.92, Math.max(0.25, w));
  h = Math.min(0.92, Math.max(0.2, h));
  cropRect = {
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h
  };
}

function loadImageIntoCropper(src, labelText) {
  cropImg = null;
  cropRotation = 0;
  cropFineAngle = 0;
  $("fineAngleInput").value = "0";
  $("fineAngleLabel").textContent = "0°";
  $("croppedResultWrap").classList.add("hidden");
  $("croppedResultImg").removeAttribute("src");
  $("uploadFileName").textContent = labelText || "已載入名片圖片";

  cropBaseCache = null;
  cropBaseKey = "";
  const img = new Image();
  img.onload = () => {
    cropImg = downscaleSourceImage(img, CROP_SOURCE_MAX_SIDE);
    resetCropBoxToCard();
    $("imagePreviewWrap").classList.remove("hidden");
    drawCropCanvas();
  };
  img.onerror = () => {
    showToast("無法讀取這張圖片，請換一張試試", "error");
  };
  img.src = src;
}

function handleImageSelect() {
  const file = $("imageInput").files[0];
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }

  if (!file) {
    cropImg = null;
    $("uploadFileName").textContent = "選擇圖片／相簿";
    $("imagePreviewWrap").classList.add("hidden");
    return;
  }

  previewObjectUrl = URL.createObjectURL(file);
  loadImageIntoCropper(previewObjectUrl, file.name);
}

/* ===== HTML5 相機對齊框直拍（getUserMedia） ===== */
async function openCameraModal() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast("此瀏覽器不支援直接開啟網頁相機，請改用左側「選擇圖片／相簿」拍照", "warning");
    return;
  }
  $("cameraModal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  await startCameraStream();
}

async function startCameraStream() {
  stopCameraStream();
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: cameraFacing },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      },
      audio: false
    });
    const video = $("cameraVideo");
    video.srcObject = cameraStream;
    await video.play();
  } catch (err) {
    console.error("開啟相機失敗:", err);
    closeCameraModal();
    showToast("無法開啟相機（請確認已允許相機權限，並於 https:// 或 localhost 開啟）", "error");
  }
}

function stopCameraStream() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
  }
  const video = $("cameraVideo");
  if (video) video.srcObject = null;
}

function closeCameraModal() {
  stopCameraStream();
  $("cameraModal").classList.add("hidden");
  document.body.style.overflow = "";
}

async function switchCameraFacing() {
  cameraFacing = cameraFacing === "environment" ? "user" : "environment";
  await startCameraStream();
}

function captureCameraFrame() {
  const video = $("cameraVideo");
  if (!video.videoWidth || !video.videoHeight) {
    showToast("相機畫面尚未就緒，請稍候 1 秒再拍", "warning");
    return;
  }

  // 計算 object-fit: cover 下黃色名片導引框對應到原始高畫質影像的精準區域
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const viewRect = video.getBoundingClientRect();
  const guideEl = document.querySelector(".camera-guide-frame");
  const guideRect = guideEl.getBoundingClientRect();

  const coverScale = Math.max(viewRect.width / vw, viewRect.height / vh);
  const renderedW = vw * coverScale;
  const renderedH = vh * coverScale;
  const offsetX = (viewRect.width - renderedW) / 2;
  const offsetY = (viewRect.height - renderedH) / 2;

  // 多留 4% 安全邊距，避免名片邊緣被切到，進裁切器後還可微調
  const marginX = guideRect.width * 0.04;
  const marginY = guideRect.height * 0.04;
  const sx = Math.max(0, Math.round((guideRect.left - marginX - viewRect.left - offsetX) / coverScale));
  const sy = Math.max(0, Math.round((guideRect.top - marginY - viewRect.top - offsetY) / coverScale));
  const sw = Math.min(vw - sx, Math.round((guideRect.width + marginX * 2) / coverScale));
  const sh = Math.min(vh - sy, Math.round((guideRect.height + marginY * 2) / coverScale));

  const cap = document.createElement("canvas");
  cap.width = Math.max(100, sw);
  cap.height = Math.max(100, sh);
  cap.getContext("2d").drawImage(video, sx, sy, sw, sh, 0, 0, cap.width, cap.height);

  const dataUrl = cap.toDataURL("image/jpeg", 0.95);
  closeCameraModal();

  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
  loadImageIntoCropper(dataUrl, "相機對框拍攝.jpg");
  // 相機已對準名片，預設展開較大裁切框
  setTimeout(() => {
    cropRect = { x: 0.03, y: 0.03, w: 0.94, h: 0.94 };
    drawCropCanvas();
  }, 60);
  showToast("拍攝完成！請確認裁切框後按「開始 OCR 辨識」", "success");
}

/* 把原始照片縮到合理尺寸（回傳帶 naturalWidth/naturalHeight 的 canvas，沿用既有程式） */
function downscaleSourceImage(img, maxSide) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  if (scale >= 1) return img;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, c.width, c.height);
  c.naturalWidth = c.width;
  c.naturalHeight = c.height;
  return c;
}

function getRotatedBaseCanvas() {
  const key = `${cropRotation}|${cropFineAngle}`;
  if (cropBaseCache && cropBaseKey === key) return cropBaseCache;
  const w = cropRotation % 180 === 0 ? cropImg.naturalWidth : cropImg.naturalHeight;
  const h = cropRotation % 180 === 0 ? cropImg.naturalHeight : cropImg.naturalWidth;
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const ctx = off.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.translate(w / 2, h / 2);
  ctx.rotate(((cropRotation + cropFineAngle) * Math.PI) / 180);
  ctx.drawImage(cropImg, -cropImg.naturalWidth / 2, -cropImg.naturalHeight / 2);
  cropBaseCache = off;
  cropBaseKey = key;
  return off;
}

function drawCropCanvas() {
  if (!cropImg) return;
  const canvas = $("cropCanvas");
  const ctx = canvas.getContext("2d");
  const base = getRotatedBaseCanvas();

  // 限制預覽畫布解析度保持拖曳流暢
  const maxDim = 760;
  const scale = Math.min(1, maxDim / Math.max(base.width, base.height));
  const cw = Math.max(1, Math.round(base.width * scale));
  const ch = Math.max(1, Math.round(base.height * scale));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }

  // 1. 畫原圖與半透明暗遮罩
  ctx.clearRect(0, 0, cw, ch);
  ctx.drawImage(base, 0, 0, cw, ch);
  ctx.fillStyle = "rgba(0, 0, 0, 0.56)";
  ctx.fillRect(0, 0, cw, ch);

  const rx = cropRect.x * cw;
  const ry = cropRect.y * ch;
  const rw = cropRect.w * cw;
  const rh = cropRect.h * ch;

  // 2. 框內還原清晰原圖
  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();
  ctx.drawImage(base, 0, 0, cw, ch);

  // 3. 九宮格對齊輔助線
  ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
  ctx.lineWidth = Math.max(1, cw / 500);
  for (let i = 1; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(rx + (rw * i) / 3, ry);
    ctx.lineTo(rx + (rw * i) / 3, ry + rh);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(rx, ry + (rh * i) / 3);
    ctx.lineTo(rx + rw, ry + (rh * i) / 3);
    ctx.stroke();
  }
  ctx.restore();

  // 4. 高對比雙層裁切外框（深淺名片都清楚可見）
  const lineW = Math.max(2.5, cw / 220);
  ctx.strokeStyle = "#1e1b18";
  ctx.lineWidth = lineW + 2;
  ctx.strokeRect(rx, ry, rw, rh);

  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = lineW;
  ctx.strokeRect(rx, ry, rw, rh);

  // 5. 四角大拖曳圓點把手（方便手機觸控）
  const handleR = Math.max(9, cw / 45);
  const corners = [
    [rx, ry],
    [rx + rw, ry],
    [rx, ry + rh],
    [rx + rw, ry + rh]
  ];
  corners.forEach(([cx, cy]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, handleR, 0, Math.PI * 2);
    ctx.fillStyle = "#facc15";
    ctx.fill();
    ctx.lineWidth = Math.max(2, cw / 280);
    ctx.strokeStyle = "#1e1b18";
    ctx.stroke();
  });
}

function initCropCanvasEvents() {
  const canvas = $("cropCanvas");

  const getNormPoint = e => {
    const rect = canvas.getBoundingClientRect();
    return {
      nx: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      ny: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
      rect
    };
  };

  const hitTestMode = (nx, ny, rect) => {
    // 轉成畫面像素距離做點擊判定，確保手機手指好抓取
    const px = nx * rect.width;
    const py = ny * rect.height;
    const x1 = cropRect.x * rect.width;
    const y1 = cropRect.y * rect.height;
    const x2 = (cropRect.x + cropRect.w) * rect.width;
    const y2 = (cropRect.y + cropRect.h) * rect.height;
    const hitR = 26;

    if (Math.hypot(px - x1, py - y1) <= hitR) return "nw";
    if (Math.hypot(px - x2, py - y1) <= hitR) return "ne";
    if (Math.hypot(px - x1, py - y2) <= hitR) return "sw";
    if (Math.hypot(px - x2, py - y2) <= hitR) return "se";
    if (px >= x1 && px <= x2 && py >= y1 && py <= y2) return "move";
    return "new";
  };

  canvas.addEventListener("pointerdown", e => {
    if (!cropImg) return;
    e.preventDefault();
    const { nx, ny, rect } = getNormPoint(e);
    const mode = hitTestMode(nx, ny, rect);
    cropDrag = {
      mode,
      startX: nx,
      startY: ny,
      orig: { ...cropRect }
    };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", e => {
    if (!cropImg) return;
    const { nx, ny, rect } = getNormPoint(e);

    if (!cropDrag) {
      const hoverMode = hitTestMode(nx, ny, rect);
      canvas.style.cursor =
        hoverMode === "nw" || hoverMode === "se" ? "nwse-resize" :
        hoverMode === "ne" || hoverMode === "sw" ? "nesw-resize" :
        hoverMode === "move" ? "grab" : "crosshair";
      return;
    }

    e.preventDefault();
    const minSize = 0.08;
    const o = cropDrag.orig;
    const dx = nx - cropDrag.startX;
    const dy = ny - cropDrag.startY;

    if (cropDrag.mode === "move") {
      cropRect.x = Math.min(1 - o.w, Math.max(0, o.x + dx));
      cropRect.y = Math.min(1 - o.h, Math.max(0, o.y + dy));
    } else if (cropDrag.mode === "new") {
      const x1 = Math.min(cropDrag.startX, nx);
      const y1 = Math.min(cropDrag.startY, ny);
      const w = Math.max(minSize, Math.abs(nx - cropDrag.startX));
      const h = Math.max(minSize, Math.abs(ny - cropDrag.startY));
      cropRect = { x: x1, y: y1, w: Math.min(1 - x1, w), h: Math.min(1 - y1, h) };
    } else {
      let x1 = o.x;
      let y1 = o.y;
      let x2 = o.x + o.w;
      let y2 = o.y + o.h;
      if (cropDrag.mode.includes("w")) x1 = Math.min(x2 - minSize, Math.max(0, nx));
      if (cropDrag.mode.includes("e")) x2 = Math.max(x1 + minSize, Math.min(1, nx));
      if (cropDrag.mode.includes("n")) y1 = Math.min(y2 - minSize, Math.max(0, ny));
      if (cropDrag.mode.includes("s")) y2 = Math.max(y1 + minSize, Math.min(1, ny));
      cropRect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }

    drawCropCanvas();
  });

  const endDrag = () => { cropDrag = null; };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
}

function buildCroppedCanvasForOcr(filterMode, engineMode) {
  const base = getRotatedBaseCanvas();
  const sx = Math.round(cropRect.x * base.width);
  const sy = Math.round(cropRect.y * base.height);
  const sw = Math.max(20, Math.round(cropRect.w * base.width));
  const sh = Math.max(20, Math.round(cropRect.h * base.height));

  let scale = 1;
  if (engineMode === "paddle") {
    // PaddleOCR：長邊控制在 1280px。放大到 2400px 不會更準，只會讓偵測模型記憶體暴增（手機閃退主因）
    const longSide = Math.max(sw, sh);
    if (longSide > PADDLE_MAX_SIDE) scale = PADDLE_MAX_SIDE / longSide;
    else if (longSide < 800) scale = Math.min(2, 960 / longSide);
  } else {
    // Tesseract：放大至最適合繁中 LSTM 辨字的高解析度（目標寬約 1800px，上限 2400px）
    if (sw < 1800) scale = Math.min(3.5, 1800 / sw);
    if (sw * scale > 2400) scale = 2400 / sw;
  }
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  // 1. 先繪製並處理裁切內容
  const work = document.createElement("canvas");
  work.width = dw;
  work.height = dh;
  const wctx = work.getContext("2d", { willReadFrequently: true });
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = "high";
  wctx.drawImage(base, sx, sy, sw, sh, 0, 0, dw, dh);

  if (filterMode === "deshadow") {
    applyDeshadowNormalize(wctx, dw, dh);
  } else if (filterMode === "contrast") {
    applyAutoContrastGray(wctx, dw, dh);
  } else if (filterMode === "bw") {
    applyAdaptiveBinary(wctx, dw, dh);
  }

  // 2. 四周自動補上 48px 純白留白，防止 Tesseract 漏認靠邊字元
  const pad = engineMode === "paddle" ? 16 : 48;
  const padded = document.createElement("canvas");
  padded.width = dw + pad * 2;
  padded.height = dh + pad * 2;
  const pctx = padded.getContext("2d");
  pctx.fillStyle = "#ffffff";
  pctx.fillRect(0, 0, padded.width, padded.height);
  pctx.drawImage(work, pad, pad);

  return { canvas: padded, fullBase: base };
}

/* 建立 2D 積分圖（Summed-Area Table）用於 O(1) 局部陰影均光與二值化 */
function buildIntegralGray(data, w, h) {
  const n = w * h;
  const gray = new Uint8ClampedArray(n);
  const integral = new Float64Array((w + 1) * (h + 1));
  const stride = w + 1;

  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowOff = y * w;
    const iRow = (y + 1) * stride;
    const iPrev = y * stride;
    for (let x = 0; x < w; x++) {
      const di = (rowOff + x) * 4;
      const lum = 0.299 * data[di] + 0.587 * data[di + 1] + 0.114 * data[di + 2];
      gray[rowOff + x] = lum;
      rowSum += lum;
      integral[iRow + x + 1] = integral[iPrev + x + 1] + rowSum;
    }
  }
  return { gray, integral, stride };
}

/* 模式 1（推薦）：局部均光去陰影白紙強化（消除灰底陰影同時保留繁中細筆劃） */
function applyDeshadowNormalize(ctx, w, h) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const { gray, integral, stride } = buildIntegralGray(data, w, h);

  // 視窗半徑約為寬度 3.5%（至少 18px），足以涵蓋陰影但保留文字對比
  const r = Math.max(18, Math.min(55, Math.round(w * 0.035)));
  const norm = new Uint8ClampedArray(w * h);

  for (let y = 0; y < h; y++) {
    const y1 = Math.max(0, y - r);
    const y2 = Math.min(h - 1, y + r);
    const r1 = y1 * stride;
    const r2 = (y2 + 1) * stride;
    for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - r);
      const x2 = Math.min(w - 1, x + r);
      const area = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum = integral[r2 + x2 + 1] - integral[r1 + x2 + 1] - integral[r2 + x1] + integral[r1 + x1];
      const localMean = Math.max(24, sum / area);

      const idx = y * w + x;
      // 除以局部平均亮度，把不均勻陰影拉平為一致白紙
      let v = (gray[idx] / localMean) * 246;
      // 溫和對比加強：> 226 歸純白，暗墨更紮實
      if (v >= 226) {
        v = 255;
      } else {
        v = ((v - 115) * 1.45) + 115;
        if (v < 0) v = 0;
        else if (v > 255) v = 255;
      }
      norm[idx] = Math.round(v);
    }
  }

  // 輕度 3x3 銳化提升小字邊緣清晰度
  applyGentleSharpen(norm, data, w, h);
  ctx.putImageData(imgData, 0, 0);
}

/* 模式 2：全域自動對比灰階 */
function applyAutoContrastGray(ctx, w, h) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const pixelCount = w * h;
  const gray = new Uint8ClampedArray(pixelCount);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    gray[p] = lum;
    hist[lum]++;
  }

  let low = 0;
  let high = 255;
  let acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= pixelCount * 0.02) { low = v; break; } }
  acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= pixelCount * 0.94) { high = v; break; } }
  const range = Math.max(20, high - low);

  const stretched = new Uint8ClampedArray(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    let v = ((gray[p] - low) * 255) / range;
    if (v > 210) v = 255;
    stretched[p] = Math.min(255, Math.max(0, Math.round(v)));
  }

  applyGentleSharpen(stretched, data, w, h);
  ctx.putImageData(imgData, 0, 0);
}

/* 模式 3：Bradley-Roth 局部自適應純黑白二值化 */
function applyAdaptiveBinary(ctx, w, h) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const { gray, integral, stride } = buildIntegralGray(data, w, h);
  const r = Math.max(14, Math.min(44, Math.round(w * 0.028)));
  const thresholdRatio = 0.89;

  for (let y = 0; y < h; y++) {
    const y1 = Math.max(0, y - r);
    const y2 = Math.min(h - 1, y + r);
    const r1 = y1 * stride;
    const r2 = (y2 + 1) * stride;
    for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - r);
      const x2 = Math.min(w - 1, x + r);
      const area = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum = integral[r2 + x2 + 1] - integral[r1 + x2 + 1] - integral[r2 + x1] + integral[r1 + x1];
      const idx = y * w + x;
      const bw = gray[idx] * area < sum * thresholdRatio ? 0 : 255;
      const di = idx * 4;
      data[di] = data[di + 1] = data[di + 2] = bw;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

function applyGentleSharpen(src, destRgba, w, h) {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      let val = src[idx];
      if (y > 0 && y < h - 1 && x > 0 && x < w - 1) {
        const sharp = 5 * val - src[idx - 1] - src[idx + 1] - src[idx - w] - src[idx + w];
        val = Math.min(255, Math.max(0, Math.round(val * 0.65 + sharp * 0.35)));
      }
      const di = idx * 4;
      destRgba[di] = destRgba[di + 1] = destRgba[di + 2] = val;
    }
  }
}

/* 全裝置 QR Code 同步偵測（原生 BarcodeDetector ＋ jsQR 跨瀏覽器備援） */
async function detectQrFromCanvas(canvas) {
  const results = [];

  if ("BarcodeDetector" in window) {
    try {
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      const codes = await detector.detect(canvas);
      codes.forEach(c => {
        const val = (c.rawValue || "").trim();
        if (val && !results.includes(val)) results.push(val);
      });
    } catch {}
  }

  if (!results.length && typeof window.jsQR === "function") {
    try {
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(canvas.width, canvas.height));
      const tw = Math.max(1, Math.round(canvas.width * scale));
      const th = Math.max(1, Math.round(canvas.height * scale));
      const tmp = document.createElement("canvas");
      tmp.width = tw;
      tmp.height = th;
      const tctx = tmp.getContext("2d", { willReadFrequently: true });
      tctx.drawImage(canvas, 0, 0, tw, th);
      const imgData = tctx.getImageData(0, 0, tw, th);
      const qr = window.jsQR(imgData.data, tw, th, { inversionAttempts: "attemptBoth" });
      if (qr && qr.data && qr.data.trim()) {
        results.push(qr.data.trim());
      }
    } catch (err) {
      console.warn("jsQR 解析略過:", err);
    }
  }

  return results;
}

let paddleLineProgressCb = null;

function loadExternalScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-dynamic-src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === "1") return resolve();
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error(`無法載入 ${src}`)), { once: true });
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.dataset.dynamicSrc = src;
    s.addEventListener("load", () => {
      s.dataset.loaded = "1";
      resolve();
    }, { once: true });
    s.addEventListener("error", () => reject(new Error(`無法載入 ${src}`)), { once: true });
    document.head.appendChild(s);
  });
}

/* 載入並快取瀏覽器端 PaddleOCR（esearch-ocr 純 JS 封裝 + ONNX Runtime Web + PP-OCRv5，原生支援繁體中文） */
async function getPaddleOcr(onStatus) {
  if (cachedPaddleOcr) return cachedPaddleOcr;

  onStatus("正在載入 ONNX Runtime Web 推理引擎...", 16);
  if (!window.ort) {
    await loadExternalScript("https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.min.js");
  }
  const ort = window.ort;
  if (!ort || !ort.InferenceSession) {
    throw new Error("ONNX Runtime Web 初始化失敗");
  }
  ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";
  ort.env.wasm.numThreads = 1; // 相容 GitHub Pages（免 COOP/COEP 標頭）

  onStatus("正在載入 PaddleOCR 核心模組與字典...", 30);
  const ocrLib = await import("https://cdn.jsdelivr.net/npm/esearch-ocr@8.5.2/dist/esearch-ocr.js");

  // 使用標準 HTMLCanvasElement 確保 iPhone Safari 舊版也能相容
  ocrLib.setOCREnv({
    canvas: (w, h) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c;
    }
  });

  // PP-OCRv5 mobile 模型自行放在網站 models/ 資料夾（同網域，免 CORS；GitHub Pages 單檔 < 100MB 沒問題）
  const modelBase = new URL("models", document.baseURI).href;
  const dicRes = await fetch(`${modelBase}/ppocrv5_dict.txt`);
  if (!dicRes.ok) throw new Error(`字典檔下載失敗 (${dicRes.status})`);
  const decodeDic = await dicRes.text();

  onStatus("正在下載 PaddleOCR PP-OCRv5 模型（約 21MB，首次載入後自動快取）...", 48);
  cachedPaddleOcr = await ocrLib.init({
    ort,
    ortOption: { executionProviders: ["wasm"] },
    det: {
      input: `${modelBase}/ppocr_v5_mobile_det.onnx`,
      ratio: 1
    },
    rec: {
      input: `${modelBase}/ppocr_v5_mobile_rec.onnx`,
      decodeDic,
      optimize: { space: false }, // v5 模型必須關閉，否則會多出大量空白
      on: (index, _result, total) => {
        if (paddleLineProgressCb && total > 0) {
          paddleLineProgressCb(index + 1, total);
        }
      }
    }
  });

  return cachedPaddleOcr;
}

/* 這些字本身就是正確的繁體字（常見於姓氏、地名），OpenCC 會誤轉：范→範、余→餘、于→於、里→裡、台→臺、了解→瞭解… */
const OPENCC_KEEP_CHARS = new Set("范余于里台郁朴云了干咸丰采谷后沈姜征只准冲斗才面制".split(""));

/* 載入並快取 OpenCC-js：只把 OCR 偶爾吐出的「純簡體字」（电话东楼统编…）轉回台灣正體，保留上面那些合法繁體字 */
async function convertToTaiwanTraditional(text) {
  if (!text) return "";
  try {
    if (!cachedOpenCcToTw) {
      const { Converter } = await import("https://cdn.jsdelivr.net/npm/opencc-js@1.4.2/dist/esm/cn2t.js");
      cachedOpenCcToTw = Converter({ from: "cn", to: "tw" });
    }
    const src = Array.from(text);
    let out = Array.from(cachedOpenCcToTw(text));
    if (out.length !== src.length) {
      // 長度不一致時改逐字轉換，才能逐字保護
      out = src.map(ch => cachedOpenCcToTw(ch));
    }
    return out.map((ch, i) => (OPENCC_KEEP_CHARS.has(src[i]) ? src[i] : ch)).join("");
  } catch (err) {
    console.warn("OpenCC 繁中轉換載入略過:", err);
    return text;
  }
}

/* 取得快取的高精度 / 快速 Tesseract Worker */
async function getOcrWorker(lang, modelMode, onProgress) {
  const key = `${lang}|${modelMode}`;
  if (cachedOcrWorker && cachedOcrKey === key) {
    return cachedOcrWorker;
  }

  if (cachedOcrWorker) {
    try { await cachedOcrWorker.terminate(); } catch {}
    cachedOcrWorker = null;
    cachedOcrKey = "";
  }

  const langPath = modelMode === "best"
    ? "https://tessdata.projectnaptha.com/4.0.0_best"
    : "https://tessdata.projectnaptha.com/4.0.0_fast";

  const worker = await Tesseract.createWorker(lang, 1, {
    langPath,
    logger: onProgress
  });
  await worker.setParameters({
    tessedit_pageseg_mode: "3",
    preserve_interword_spaces: "1"
  });

  cachedOcrWorker = worker;
  cachedOcrKey = key;
  return worker;
}

/* OCR 辨字後處理除錯：合併繁中多餘空白、修正常見電話與 Email 誤判 */
function cleanOcrText(rawText) {
  const lines = String(rawText || "")
    .replace(/\r/g, "")
    .split("\n")
    .map(line => line.trim())
    .filter(line => line && !/^[\s|~_.,\-=*•·]+$/.test(line));

  const cleaned = lines.map(line => {
    let s = line
      .replace(/[：]/g, "：")
      .replace(/\s{2,}/g, " ")
      .replace(/e[\s-]*mai[1l|]/gi, "e-mail");

    // 1. 合併中文字與中文字／中文標點之間被誤插的空白（如「高 雄 市 大 樹 區」→「高雄市大樹區」）
    let prev = "";
    while (prev !== s) {
      prev = s;
      s = s.replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, "$1$2");
    }
    s = s.replace(/([\u4e00-\u9fff])\s*([：，、。；（）])/g, "$1$2")
         .replace(/([：，、。；（）])\s*([\u4e00-\u9fff])/g, "$1$2");

    // 2. 修正 Email 中被切斷的空白（如 wcyang @ isu . edu . tw）
    if (/@/.test(s)) {
      s = s.replace(/\s*@\s*/g, "@");
      let prevMail = "";
      while (prevMail !== s) {
        prevMail = s;
        s = s.replace(/(@[A-Za-z0-9.-]+)\s*\.\s*([A-Za-z0-9-]+)/g, "$1.$2");
      }
    }

    // 3. 電話／手機／傳真行內修正 O/o→0 與 l/I→1（含連續 ll）
    if (/電話|手機|傳真|tel|mobile|phone|fax|統編|統一編號/i.test(s)) {
      let prevNum = "";
      while (prevNum !== s) {
        prevNum = s;
        s = s.replace(/([:\s：\-()0-9])([Oo])(?=[0-9\-()Oo\s]|$)/g, "$10")
             .replace(/([0-9\-()])([lI|])(?=[0-9\-()lI|\s]|$)/g, "$11");
      }
    }

    return s.trim();
  });

  return cleaned.filter(Boolean).join("\n");
}

function clearOcrArea() {
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
  cropImg = null;
  cropBaseCache = null;
  cropBaseKey = "";
  cropRotation = 0;
  cropFineAngle = 0;
  cropDrag = null;
  $("imageInput").value = "";
  $("uploadFileName").textContent = "選擇圖片／相簿";
  $("fineAngleInput").value = "0";
  $("fineAngleLabel").textContent = "0°";
  $("imagePreviewWrap").classList.add("hidden");
  $("croppedResultWrap").classList.add("hidden");
  $("croppedResultImg").removeAttribute("src");
  $("ocrProgressWrap").classList.add("hidden");
  $("ocrProgressBar").style.width = "0%";
  $("ocrStatus").textContent = "";
  $("ocrText").value = "";
}

async function handleRunOcr() {
  if (!cropImg) {
    showToast("請先選擇圖片或使用「相機對框直拍」", "warning");
    return;
  }

  const engineMode = $("ocrEngineMode").value;
  if (engineMode === "tesseract" && typeof Tesseract === "undefined") {
    showToast("Tesseract OCR 引擎尚在載入中，請稍候再試", "warning");
    return;
  }

  const ocrBtn = $("ocrBtn");
  ocrBtn.disabled = true;
  $("ocrProgressWrap").classList.remove("hidden");
  $("ocrProgressBar").style.width = "8%";
  $("ocrStatus").textContent = "正在準備名片裁切影像...";

  const setProgress = (msg, pct) => {
    $("ocrStatus").textContent = msg;
    if (typeof pct === "number") $("ocrProgressBar").style.width = `${pct}%`;
  };

  try {
    const rawFilter = $("ocrFilterMode").value;
    // 智慧前處理：PaddleOCR 深度學習模型最擅長自然彩色圖；Tesseract 則需要去陰影高對比
    const effectiveFilter = rawFilter === "auto"
      ? (engineMode === "paddle" ? "none" : "deshadow")
      : rawFilter;

    const { canvas: croppedCanvas, fullBase } = buildCroppedCanvasForOcr(effectiveFilter, engineMode);

    $("croppedResultImg").src = croppedCanvas.toDataURL("image/png");
    $("croppedResultWrap").classList.remove("hidden");

    // 同步進行全裝置 QR Code 掃描（jsQR + BarcodeDetector）
    const qrResults = await detectQrFromCanvas(fullBase);

    let rawText = "";
    let usedEngineName = "PaddleOCR";

    if (engineMode === "paddle") {
      try {
        const paddle = await getPaddleOcr(setProgress);
        setProgress("PaddleOCR 正在偵測文字區塊...", 66);
        paddleLineProgressCb = (done, total) => {
          const pct = Math.min(90, 68 + Math.round((done / total) * 22));
          setProgress(`PaddleOCR 深度辨字中（第 ${done} / ${total} 行）...`, pct);
        };
        const res = await paddle.ocr(croppedCanvas);
        paddleLineProgressCb = null;
        // 優先採用逐行 src（保留原始名片每行換行，最利於欄位整理）
        const sourceLines = (res?.src && res.src.length ? res.src : res?.parragraphs) || [];
        const lines = sourceLines
          .filter(item => (item.mean ?? 1) >= 0.45)
          .map(item => (item.text || "").trim())
          .filter(Boolean);
        // PP-OCRv5 大多直接輸出繁體；少數字仍會吐簡體（如「统一编號」），用保護姓氏地名的安全版 OpenCC 補正
        setProgress("正在校正為台灣繁體中文...", 93);
        rawText = await convertToTaiwanTraditional(lines.join("\n"));
      } catch (paddleErr) {
        paddleLineProgressCb = null;
        console.error("PaddleOCR 執行失敗，自動切換 Tesseract 備援:", paddleErr);
        showToast(`PaddleOCR 失敗（${paddleErr?.message || "網路或相容性問題"}），已切換 Tesseract 備援`, "warning");
        usedEngineName = "Tesseract（備援）";
        // 改用 Tesseract 專用的放大＋去陰影影像，而不是給 Paddle 的 1280px 原色圖
        const tessFilter = rawFilter === "auto" ? "deshadow" : rawFilter;
        const { canvas: tessCanvas } = buildCroppedCanvasForOcr(tessFilter, "tesseract");
        rawText = await runTesseractEngine(tessCanvas, setProgress);
      }
    } else {
      usedEngineName = "Tesseract";
      rawText = await runTesseractEngine(croppedCanvas, setProgress);
    }

    let finalText = cleanOcrText(rawText);

    if (qrResults.length) {
      const qrBlock = qrResults.join("\n");
      finalText = finalText ? `${finalText}\n${qrBlock}` : qrBlock;
      showToast("同時偵測到名片 QR Code，已自動併入結果！", "success");
    }

    $("ocrProgressBar").style.width = "100%";
    $("ocrText").value = finalText;

    if (finalText && !$("editingId").value) {
      const count = fillForm(parseCardText(finalText));
      $("ocrStatus").textContent = `${usedEngineName} 辨識完成！已自動填入 ${count} 個欄位（可於文字區微調）`;
      showToast(`${usedEngineName} 辨識完成，已自動填入 ${count} 個欄位！`, "success");
    } else {
      $("ocrStatus").textContent = `${usedEngineName} 辨識完成！請確認文字後按「智慧整理並帶入欄位」`;
      showToast(`${usedEngineName} 辨識完成`, "success");
    }
  } catch (err) {
    console.error("OCR 失敗:", err);
    $("ocrStatus").textContent = "圖片辨識失敗，請調整裁切框或改用上方「一鍵貼上並自動整理欄位」。";
    showToast("OCR 辨識失敗", "error");
  } finally {
    ocrBtn.disabled = false;
  }
}

async function runTesseractEngine(croppedCanvas, setProgress) {
  const langMode = $("ocrLangMode").value;
  const modelMode = $("ocrModelMode").value;
  const onProgress = m => {
    if (m.status === "loading language traineddata") {
      setProgress(
        modelMode === "best"
          ? "首次載入高精度繁中辨字模型（完成後會自動快取）..."
          : "正在載入辨字模型...",
        Math.max(15, Math.round((m.progress || 0) * 45))
      );
    } else if (m.status === "recognizing text") {
      const pct = Math.round((m.progress || 0) * 100);
      setProgress(`Tesseract 辨字運算中... ${pct}%`, Math.max(45, pct));
    }
  };

  try {
    const worker = await getOcrWorker(langMode, modelMode, onProgress);
    const res = await worker.recognize(croppedCanvas);
    return res?.data?.text || "";
  } catch (workerErr) {
    console.warn("高精度 Worker 載入失敗，自動切換預設引擎:", workerErr);
    setProgress("切換備援辨字引擎運算中...", 50);
    const fallbackRes = await Tesseract.recognize(croppedCanvas, langMode, { logger: onProgress });
    return fallbackRes?.data?.text || "";
  }
}

async function handlePasteAndParse() {
  if (!navigator.clipboard || !navigator.clipboard.readText) {
    $("ocrText").focus();
    showToast("請在下方文字框長按「貼上」，再點「智慧整理並帶入欄位」", "info");
    return;
  }

  try {
    const clip = (await navigator.clipboard.readText() || "").trim();
    if (!clip) {
      showToast("剪貼簿目前是空的，請先用手機原況文字或 Google 鏡頭複製名片文字", "warning");
      return;
    }
    const cleaned = cleanOcrText(clip);
    $("ocrText").value = cleaned;
    const count = fillForm(parseCardText(cleaned));
    showToast(count ? `已貼上並智慧填入 ${count} 個欄位，請核對後儲存！` : "已貼上文字，請手動微調後再整理", count ? "success" : "info");
  } catch {
    $("ocrText").focus();
    showToast("瀏覽器未開放自動讀取剪貼簿，請直接在下方文字框貼上後按「智慧整理」", "info");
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

  // 擷取統一編號（可自動補進備註，不干擾電話／地址）
  let taxId = "";
  const taxMatch = raw.match(/(?:統一編號|統編)[:：\s]*(\d{8})/);
  if (taxMatch) taxId = `統一編號：${taxMatch[1]}`;

  // 區分台灣手機（09xx 或 +886 9xx）與公司電話（排除傳真與統編）
  let mobile = "";
  let phone = "";
  const mobileRegex = /(?:\+?886[-\s]?9\d{2}[-\s]?\d{3}[-\s]?\d{3}|09\d{2}[-\s]?\d{3}[-\s]?\d{3})/;
  const generalPhoneRegex = /((?:\+?\d|\(\d{2,4}\))[\d\s\-()]{6,}\d(?:\s*(?:轉|分機|#|ext\.?)\s*\d+)?)/i;

  const mobileMatch = raw.match(mobileRegex);
  if (mobileMatch) mobile = mobileMatch[0].trim();

  for (const line of lines) {
    if (/^(?:fax|傳真|統一編號|統編)/i.test(line)) continue;
    // 若同一行同時有「電話：... 傳真：...」，先切掉傳真之後的部分
    const beforeFax = line.split(/fax|傳真|統一編號|統編/i)[0];
    const candidate = beforeFax.replace(mobileRegex, "").trim();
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

  const stripLabel = s => s.replace(/^(?:姓名|公司|公司名稱|單位|機構|職稱|頭銜|校址|地址|住址|Add(?:ress)?)[:：\s]*/i, "").trim();
  const companyWords = ["公司", "股份", "有限", "企業", "科技", "實業", "商行", "工作室", "集團", "事務所", "協會", "銀行", "醫院", "診所", "大學", "學院", "學校", "研究所", "基金會", "中心", "公會", "Co.,", "Ltd", "Inc.", "University"];
  const titleWords = ["經理", "主任", "專員", "業務", "總監", "負責人", "設計師", "工程師", "執行長", "顧問", "副總", "協理", "處長", "部長", "課長", "組長", "秘書", "特助", "董事長", "總經理", "教授", "副教授", "助理教授", "講師", "院長", "校長", "所長", "醫師", "律師", "會計師", "建築師", "CEO", "CTO", "CFO", "Manager", "Director", "Professor"];
  const addressWords = ["市", "縣", "區", "鄉", "鎮", "路", "街", "巷", "弄", "號", "樓", "F"];

  for (const line of lines) {
    if (companyWords.some(w => line.includes(w))) {
      company = stripLabel(line);
      break;
    }
  }

  for (const line of lines) {
    if (stripLabel(line) === company) continue;
    if (titleWords.some(w => line.includes(w))) {
      title = stripLabel(line);
      break;
    }
  }

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (stripLabel(line) === company || /統一編號|統編|傳真|fax|電話|tel|email|e-mail/i.test(line)) continue;
    const hitCount = addressWords.filter(w => line.includes(w)).length;
    if (hitCount >= 2 || (line.length >= 8 && ["路", "街", "號", "樓"].some(w => line.includes(w)))) {
      address = stripLabel(line);
      break;
    }
  }

  const used = new Set([company, title, address].filter(Boolean));
  for (const line of lines) {
    const cleanLine = stripLabel(line);
    if (used.has(cleanLine)) continue;
    if (/^(?:校址|地址|住址|統一編號|統編|網站|網址)/i.test(line)) continue;
    if (/@|http|www\.|line|tel|fax|電話|手機|傳真|統編|\d{4,}/i.test(line)) continue;
    if (cleanLine.length >= 2 && cleanLine.length <= 20) {
      name = cleanLine;
      break;
    }
  }
  if (!name && lines.length) name = stripLabel(lines[0]);

  return { name, company, title, mobile, phone, email, address, website, lineId, note: taxId };
}

function fillForm(d) {
  let filled = 0;
  ["name", "company", "title", "mobile", "phone", "email", "address", "website", "lineId"].forEach(k => {
    if (d[k]) {
      $(k).value = d[k];
      filled++;
    }
  });
  if (d.note && !$("note").value.trim()) {
    $("note").value = d.note;
    filled++;
  }
  return filled;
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
