"use strict";

const searchForm = document.querySelector("#search-form");
const searchInput = document.querySelector("#search-input");
const listTitle = document.querySelector("#list-title");
const statusText = document.querySelector("#status");
const bookList = document.querySelector("#book-list");

const authForm = document.querySelector("#auth-form");
const emailInput = document.querySelector("#email-input");
const passwordInput = document.querySelector("#password-input");
const userPanel = document.querySelector("#user-panel");
const userEmail = document.querySelector("#user-email");
const logoutButton = document.querySelector("#logout-button");
const authMessage = document.querySelector("#auth-message");
const authButtons = document.querySelectorAll(".auth button");

const themeButton = document.querySelector("#theme-button");
const themeTooltip = document.querySelector("#theme-tooltip");

const bookDialog = document.querySelector("#book-dialog");
const detailPicture = document.querySelector("#detail-picture");
const detailTitle = document.querySelector("#detail-title");
const detailAuthor = document.querySelector("#detail-author");
const detailPrice = document.querySelector("#detail-price");
const detailId = document.querySelector("#detail-id");
const detailClose = document.querySelector("#detail-close");

const purchaseMessage = document.querySelector("#purchase-message");
const ordersSection = document.querySelector("#orders-section");
const ordersStatus = document.querySelector("#orders-status");
const orderList = document.querySelector("#order-list");

// SDK가 전역 이름 supabase를 사용하므로 클라이언트 이름은 다르게 짓는다.
let supabaseClient = null;

// 가장 최근 요청 번호. 늦게 도착한 이전 검색 결과를 무시하는 데 사용한다.
let latestRequest = 0;

// 현재 로그인한 회원의 id. 비로그인이면 null이다.
let currentUserId = null;

// 로그인·로그아웃·회원 전환 때마다 바뀌는 번호.
// 요청할 때의 번호와 다르면 이전 회원의 응답이므로 화면에 반영하지 않는다.
let memberVersion = 0;

// 가장 최근 주문 조회 번호
let latestOrdersRequest = 0;

let isPurchasing = false;

function formatWon(amount) {
  return `${amount.toLocaleString("ko-KR")}원`;
}

function showStatus(message, isError = false) {
  statusText.textContent = message;
  statusText.classList.toggle("error", isError);
}

// 설정을 확인하고 Supabase 클라이언트를 만든다.
function createSupabaseClient() {
  if (!window.supabase) {
    throw new Error("Supabase SDK를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.");
  }

  const { SUPABASE_URL = "", SUPABASE_PUBLISHABLE_KEY = "" } = window.APP_CONFIG ?? {};
  const isMissing = (value) => !value || value.startsWith("YOUR_");

  if (isMissing(SUPABASE_URL) || isMissing(SUPABASE_PUBLISHABLE_KEY)) {
    throw new Error("config.js에 Supabase Project URL과 Publishable key를 입력해 주세요.");
  }

  try {
    return window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  } catch (error) {
    console.error("Supabase 클라이언트 생성 실패:", error);
    throw new Error("Supabase 설정이 올바르지 않습니다. config.js를 확인해 주세요.");
  }
}

// ilike에서 특수하게 쓰이는 \, %, _ 를 일반 글자로 검색하도록 바꾼다.
function escapeLikePattern(text) {
  return text.replace(/[\\%_]/g, "\\$&");
}

// 책 표지 바탕색. 도서 번호 순서대로 돌아가며 사용한다.
const COVER_COLORS = ["#1c2b52", "#1f6b7d", "#a63f32", "#70472a", "#2b2d38", "#3a2d55"];

// 책 모양 그림을 만든다. 제목과 저자는 DB 값을 그대로 표지에 쓴다.
function createBookPicture(book) {
  const picture = document.createElement("span");
  picture.className = "book-picture";
  picture.setAttribute("aria-hidden", "true"); // 카드에 같은 글자가 있어 중복해 읽지 않게 한다.

  const model = document.createElement("span");
  model.className = "book-model";
  model.style.setProperty("--cover", COVER_COLORS[(book.id - 1) % COVER_COLORS.length]);

  const front = document.createElement("span");
  front.className = "book-front";

  const title = document.createElement("span");
  title.className = "cover-title";
  title.textContent = book.title;

  // 삽화는 도서 번호에 맞춰 images/book-번호.svg로 준비한다.
  const art = document.createElement("img");
  art.src = `./images/book-${book.id}.svg`;
  art.alt = "";
  // 삽화가 없는 도서는 제목과 저자만 있는 표지로 표시한다.
  art.addEventListener("error", () => art.remove());

  const author = document.createElement("span");
  author.className = "cover-author";
  author.textContent = book.author;

  front.append(title, art, author);
  model.append(front);
  picture.append(model);
  return picture;
}

// 목록에서 이미 조회한 도서 정보를 상세 창에 표시한다.
function openBookDetail(book) {
  detailPicture.replaceChildren(createBookPicture(book));
  detailTitle.textContent = book.title;
  detailAuthor.textContent = book.author;
  detailPrice.textContent = formatWon(book.price);
  detailId.textContent = book.id;
  bookDialog.showModal();
}

detailClose.addEventListener("click", () => bookDialog.close());

// 창 바깥의 어두운 부분을 눌러도 닫는다. Esc 키는 브라우저가 처리한다.
bookDialog.addEventListener("click", (event) => {
  if (event.target === bookDialog) bookDialog.close();
});

function createBookCard(book) {
  const card = document.createElement("li");
  card.className = "book-card";

  // DB 값이 HTML로 해석되지 않도록 textContent로 넣는다.
  const title = document.createElement("h3");
  title.textContent = book.title;

  const author = document.createElement("p");
  author.className = "book-author";
  author.textContent = `${book.author} 지음`;

  const price = document.createElement("p");
  price.className = "book-price";
  price.textContent = formatWon(book.price);

  const pictureButton = document.createElement("button");
  pictureButton.type = "button";
  pictureButton.className = "picture-button";
  pictureButton.setAttribute("aria-label", `${book.title} 상세 정보 보기`);
  pictureButton.append(createBookPicture(book));
  pictureButton.addEventListener("click", () => openBookDetail(book));

  card.append(title, author, pictureButton, price, createPurchaseForm(book));
  return card;
}

function createPurchaseForm(book) {
  const form = document.createElement("form");
  form.className = "purchase-form";
  form.noValidate = true; // 수량 오류는 한국어 메시지로 직접 안내한다.

  const label = document.createElement("label");
  label.htmlFor = `quantity-${book.id}`;
  label.textContent = "수량";

  const input = document.createElement("input");
  input.id = label.htmlFor;
  input.type = "number";
  input.min = "1";
  input.max = "10";
  input.step = "1";
  input.value = "1";

  const button = document.createElement("button");
  button.type = "submit";
  button.className = "purchase-button";
  button.textContent = "구매";
  button.setAttribute("aria-label", `${book.title} 구매`);
  button.disabled = isPurchasing; // 구매 처리 중에 검색해도 비활성 상태를 유지한다.

  form.append(label, input, button);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    purchaseBook(book, input.valueAsNumber);
  });
  return form;
}

// 도서를 조회해 화면에 표시한다. 검색어가 비어 있으면 전체를 조회한다.
async function loadBooks(keyword = "") {
  const requestNumber = ++latestRequest;

  listTitle.textContent = keyword ? `'${keyword}' 검색 결과` : "전체 도서";
  bookList.replaceChildren();
  showStatus("도서를 불러오는 중입니다...");

  try {
    let query = supabaseClient
      .from("books")
      .select("id, title, author, price")
      .order("id");

    if (keyword) {
      query = query.ilike("title", `%${escapeLikePattern(keyword)}%`);
    }

    const { data, error } = await query;

    // 기다리는 동안 새 검색이 시작되었으면 이 결과는 버린다.
    if (requestNumber !== latestRequest) return;

    if (error) throw error;

    if (data.length === 0) {
      showStatus(keyword ? "검색 결과가 없습니다." : "등록된 도서가 없습니다.");
      return;
    }

    bookList.replaceChildren(...data.map(createBookCard));
    showStatus(`총 ${data.length}권`);
  } catch (error) {
    if (requestNumber !== latestRequest) return;
    console.error("도서 조회 실패:", error);
    showStatus("도서를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.", true);
  }
}

// ---------- 모의 구매 ----------

function showPurchaseMessage(message, isError = false) {
  purchaseMessage.textContent = message;
  purchaseMessage.classList.toggle("error", isError);
}

function setPurchasing(value) {
  isPurchasing = value;
  document.querySelectorAll(".purchase-button").forEach((button) => {
    button.disabled = value;
  });
}

function getPurchaseErrorMessage(error, status) {
  // 응답을 받지 못하면 주문이 저장되었는지 알 수 없다.
  if (status === 0) {
    return "구매 결과를 확인하지 못했습니다. 내 주문을 확인한 뒤 다시 시도해 주세요.";
  }
  // P0001: purchase_book 함수가 직접 보낸 한국어 오류
  if (error.code === "P0001") return error.message;
  // 로그인 만료 또는 실행 권한 없음
  if (status === 401 || status === 403) return "로그인이 만료되었습니다. 다시 로그인해 주세요.";
  return "구매하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

async function purchaseBook(book, quantity) {
  if (isPurchasing) return;

  if (!currentUserId) {
    showPurchaseMessage("로그인이 필요합니다. 화면 위쪽에서 로그인한 뒤 구매해 주세요.", true);
    return;
  }

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
    showPurchaseMessage("수량은 1부터 10까지의 정수로 입력해 주세요.", true);
    return;
  }

  const confirmed = window.confirm(
    `모의 구매를 진행할까요? 실제로 결제되지 않습니다.\n\n` +
    `도서명: ${book.title}\n` +
    `수량: ${quantity}권\n` +
    `예상 금액: ${formatWon(book.price * quantity)}`
  );
  if (!confirmed) return;

  const version = memberVersion;
  setPurchasing(true);
  showPurchaseMessage("구매를 처리하는 중입니다...");

  try {
    // 회원, 제목, 가격은 DB 함수가 직접 확인해 저장한다.
    const { error, status } = await supabaseClient.rpc("purchase_book", {
      p_book_id: book.id,
      p_quantity: quantity
    });

    if (error) console.error("구매 실패:", error);

    // 기다리는 동안 회원이 바뀌었으면 결과를 새 화면에 표시하지 않는다.
    if (version !== memberVersion) return;

    if (error) {
      showPurchaseMessage(getPurchaseErrorMessage(error, status), true);
      if (status === 0) loadOrders();
      return;
    }

    showPurchaseMessage("모의 구매가 완료되었습니다");
    loadOrders();
  } catch (error) {
    console.error("구매 실패:", error);
    if (version === memberVersion) {
      showPurchaseMessage("구매 결과를 확인하지 못했습니다. 내 주문을 확인한 뒤 다시 시도해 주세요.", true);
    }
  } finally {
    setPurchasing(false);
  }
}

// ---------- 내 주문 ----------

function showOrdersStatus(message, isError = false) {
  ordersStatus.textContent = message;
  ordersStatus.classList.toggle("error", isError);
}

// 주문 화면을 비우고, 진행 중인 조회의 응답도 무시하게 한다.
function clearOrders() {
  latestOrdersRequest++;
  orderList.replaceChildren();
  showOrdersStatus("");
}

function createOrderItem(order) {
  const item = document.createElement("li");
  item.className = "order-item";

  const title = document.createElement("h3");
  title.textContent = order.book_title;

  const date = document.createElement("time");
  date.className = "order-date";
  date.dateTime = order.created_at;
  date.textContent = new Date(order.created_at).toLocaleString("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short"
  });

  const detail = document.createElement("p");
  detail.className = "order-detail";
  detail.textContent = `${formatWon(order.unit_price)} × ${order.quantity}권`;

  const total = document.createElement("p");
  total.className = "order-total";
  total.textContent = formatWon(order.unit_price * order.quantity);

  const info = document.createElement("div");
  info.append(title, date);

  const amount = document.createElement("div");
  amount.className = "order-amount";
  amount.append(detail, total);

  item.append(info, amount);
  return item;
}

async function loadOrders() {
  if (!currentUserId) return;

  clearOrders();
  const requestNumber = latestOrdersRequest;
  showOrdersStatus("주문을 불러오는 중입니다...");

  try {
    // user_id 필터는 조회 조건일 뿐이고, 최종 접근 제한은 RLS가 담당한다.
    const { data, error } = await supabaseClient
      .from("orders")
      .select("book_title, quantity, unit_price, created_at")
      .eq("user_id", currentUserId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    // 로그아웃, 회원 전환, 새 조회가 있었으면 이 응답은 버린다.
    if (requestNumber !== latestOrdersRequest) return;

    if (error) throw error;

    orderList.replaceChildren(...data.map(createOrderItem));
    showOrdersStatus(data.length === 0 ? "주문 내역이 없습니다." : `총 ${data.length}건`);
  } catch (error) {
    if (requestNumber !== latestOrdersRequest) return;
    console.error("주문 조회 실패:", error);
    showOrdersStatus("주문을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해 주세요.", true);
  }
}

// ---------- 회원 기능 ----------

// Supabase Auth 오류 코드를 한국어 안내로 바꾼다.
const AUTH_ERROR_MESSAGES = {
  invalid_credentials: "이메일 또는 비밀번호가 올바르지 않습니다.",
  email_not_confirmed: "이메일 확인이 필요합니다. 받은 메일의 확인 링크를 눌러 주세요.",
  user_already_exists: "이미 가입된 이메일입니다. 로그인해 주세요.",
  email_exists: "이미 가입된 이메일입니다. 로그인해 주세요.",
  weak_password: "비밀번호가 너무 약합니다. 더 길고 복잡하게 입력해 주세요.",
  email_address_invalid: "사용할 수 없는 이메일 주소입니다.",
  validation_failed: "이메일과 비밀번호 형식을 확인해 주세요.",
  signup_disabled: "현재 회원가입을 받지 않습니다.",
  email_provider_disabled: "현재 이메일 로그인을 사용할 수 없습니다.",
  over_request_rate_limit: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  over_email_send_rate_limit: "메일 발송 한도를 넘었습니다. 잠시 후 다시 시도해 주세요."
};

function getAuthErrorMessage(error) {
  if (error.name === "AuthRetryableFetchError") {
    return "서버에 연결하지 못했습니다. 인터넷 연결을 확인하거나 잠시 후 다시 시도해 주세요.";
  }
  return AUTH_ERROR_MESSAGES[error.code] ?? "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

function showAuthMessage(message, isError = false) {
  authMessage.textContent = message;
  authMessage.classList.toggle("error", isError);
}

// 로그인 상태에 따라 입력 폼과 회원 정보 중 하나만 표시한다.
function renderSession(session) {
  authForm.hidden = Boolean(session);
  userPanel.hidden = !session;
  userEmail.textContent = session?.user.email ?? "";
  ordersSection.hidden = !session;

  // 토큰 갱신처럼 회원이 그대로인 경우에는 주문을 다시 조회하지 않는다.
  const userId = session?.user.id ?? null;
  if (userId === currentUserId) return;

  currentUserId = userId;
  memberVersion++;
  clearOrders();
  showPurchaseMessage("");

  // 인증 콜백 안에서 Supabase를 바로 호출하면 멈출 수 있어 콜백이 끝난 뒤 조회한다.
  if (userId) setTimeout(loadOrders, 0);
}

// 요청하는 동안 회원 버튼을 비활성화하고, 끝나면 성공 또는 오류를 표시한다.
// action은 성공 메시지를 돌려주고, 실패하면 오류를 던진다.
async function runAuthAction(action) {
  authButtons.forEach((button) => { button.disabled = true; });
  showAuthMessage("처리 중입니다...");

  try {
    showAuthMessage(await action());
  } catch (error) {
    console.error("회원 요청 실패:", error);
    showAuthMessage(getAuthErrorMessage(error), true);
  } finally {
    authButtons.forEach((button) => { button.disabled = false; });
  }
}

async function signUp(email, password) {
  const { data, error } = await supabaseClient.auth.signUp({ email, password });
  if (error) throw error;

  passwordInput.value = "";

  // Confirm email이 켜져 있으면 가입해도 session이 없다.
  if (!data.session) {
    return "이메일 확인이 필요합니다. 받은 메일의 확인 링크를 누른 뒤 로그인해 주세요. 이미 가입한 이메일이라면 바로 로그인해 주세요.";
  }
  return "회원가입이 완료되어 로그인되었습니다.";
}

async function logIn(email, password) {
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) throw error;

  passwordInput.value = "";
  return "로그인되었습니다.";
}

async function logOut() {
  // 서버 응답을 기다리지 않고 주문을 먼저 비운다.
  memberVersion++;
  clearOrders();
  showPurchaseMessage("");

  // local: 다른 기기의 로그인은 유지하고 이 브라우저에서만 로그아웃한다.
  const { error } = await supabaseClient.auth.signOut({ scope: "local" });
  if (error) {
    loadOrders(); // 로그아웃하지 못했으면 주문을 다시 표시한다.
    throw error;
  }

  return "로그아웃되었습니다.";
}

authForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  // Enter 키로 제출하면 첫 번째 버튼인 로그인이 실행된다.
  const isSignUp = event.submitter?.value === "signup";
  runAuthAction(() => (isSignUp ? signUp(email, password) : logIn(email, password)));
});

logoutButton.addEventListener("click", () => runAuthAction(logOut));

// ---------- 화면 테마 ----------

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  // 버튼에는 눌렀을 때 바뀔 모드를 안내한다.
  themeTooltip.textContent = theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환";
}

themeButton.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(theme);
  try {
    localStorage.setItem("theme", theme);
  } catch (error) {
    console.warn("테마를 저장하지 못했습니다:", error);
  }
});

// 첫 테마는 index.html에서 이미 정했으므로 안내 문구만 맞춘다.
applyTheme(document.documentElement.dataset.theme);

// ---------- 시작 ----------

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (supabaseClient) loadBooks(searchInput.value.trim());
});

try {
  supabaseClient = createSupabaseClient();

  // 페이지를 열 때와 로그인·로그아웃할 때마다 호출된다.
  supabaseClient.auth.onAuthStateChange((event, session) => renderSession(session));

  loadBooks();
} catch (error) {
  showStatus(error.message, true);
}
