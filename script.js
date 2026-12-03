// Body Scent — ใช้ร่วมกันทุกหน้า
const APPS_SCRIPT_URL = "[APPS_SCRIPT_URL]"; // ใส่ URL ของ Apps Script web app
const CSV_URL = "[CSV_URL]";                 // ใส่ URL ของ CSV ที่ publish จาก Google Sheet

const MOODS = [
  { key: "all", label: "ทั้งหมด" },
  { key: "fresh", label: "Fresh" },
  { key: "sweet", label: "Sweet" },
  { key: "confident", label: "Confident" },
  { key: "romance", label: "Romance" }
];

// สร้าง element พร้อม class และข้อความ (textContent กันโค้ดแฝงจากข้อมูล)
function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/* ---------- product.html ---------- */

// ชื่อที่ส่งไปหน้าสั่งซื้อ เช่น "น้ำหอมฉีดตัว Fresh เล็ก 30ml"
function orderItemName(product) {
  if (product.type !== "spray") return product.name;
  const sizeLabel = product.size === "30ml" ? "เล็ก" : "ใหญ่";
  return `${product.name} ${sizeLabel} ${product.size}`;
}

function createProductCard(product) {
  const card = createEl("article", "product-card");
  card.dataset.mood = product.mood;

  const img = createEl("img");
  img.src = product.image;
  img.alt = orderItemName(product);
  img.loading = "lazy";

  const params = new URLSearchParams({
    item: orderItemName(product),
    price: product.price
  });
  const link = createEl("a", "btn btn--gold", "สั่งซื้อ");
  link.href = `order.html?${params.toString()}`;

  card.append(
    img,
    createEl("h3", "mood-title", product.name),
    createEl("p", "product-meta", product.size || "โรลออน"),
    createEl("div", "price", `${product.price} บาท`),
    link
  );
  return card;
}

function initProductPage() {
  const filterBar = document.querySelector("#filter-bar");
  const list = document.querySelector("#product-list");
  if (!filterBar || !list) return;

  filterBar.classList.add("filters");
  list.classList.add("product-grid");

  const requested = (new URLSearchParams(window.location.search).get("mood") || "").toLowerCase();
  let activeMood = MOODS.some(m => m.key === requested) ? requested : "all";
  let products = [];

  function render() {
    const visible = products.filter(p => activeMood === "all" || p.mood === activeMood);
    list.replaceChildren(...visible.map(createProductCard));

    filterBar.querySelectorAll("button").forEach(button => {
      const isActive = button.dataset.filter === activeMood;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });
  }

  filterBar.replaceChildren(...MOODS.map(mood => {
    const button = createEl("button", "btn", mood.label);
    button.type = "button";
    button.dataset.filter = mood.key;
    button.addEventListener("click", () => {
      activeMood = mood.key;
      render();
    });
    return button;
  }));

  fetch("products.json")
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(data => {
      products = data;
      render();
    })
    .catch(error => {
      console.error(error);
      list.textContent = "โหลดสินค้าไม่สำเร็จ กรุณาลองใหม่อีกครั้ง";
    });
}

/* ---------- order.html ---------- */

function initOrderPage() {
  const form = document.querySelector("#orderForm");
  if (!form) return;

  const field = id => form.querySelector(`#${id}`);

  // เติมชื่อสินค้าและราคาจาก URL ทันที
  const params = new URLSearchParams(window.location.search);
  const item = params.get("item");
  const price = params.get("price");
  if (item !== null) field("items").value = item;
  if (price !== null) field("total").value = price;

  form.addEventListener("submit", event => {
    event.preventDefault();

    const payload = {
      customerName: field("customerName").value.trim(),
      contact: field("contact").value.trim(),
      items: field("items").value.trim(),
      total: field("total").value.trim(),
      note: field("note").value.trim()
    };

    // กันกดซ้ำระหว่างกำลังส่ง
    const submitButton = form.querySelector('[type="submit"]');
    if (submitButton) submitButton.disabled = true;

    fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      body: JSON.stringify(payload)
    })
    .then(() => { window.location.href = 'thankyou.html'; })
    .catch(error => {
      console.error(error);
      alert('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
    })
    .finally(() => { if (submitButton) submitButton.disabled = false; });
  });
}

/* ---------- admin.html ---------- */

// รองรับ comma, เครื่องหมายคำพูด และการขึ้นบรรทัดใหม่ภายในช่อง
function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  const source = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < source.length; i++) {
    const char = source[i];

    if (inQuotes) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter(r => r.some(value => value.trim() !== ""));
}

function showTableMessage(tbody, message) {
  const tr = createEl("tr");
  const td = createEl("td", "", message);
  td.colSpan = 6;
  tr.append(td);
  tbody.replaceChildren(tr);
}

function initAdminPage() {
  const tbody = document.querySelector("#ordersTable tbody");
  if (!tbody) return;

  showTableMessage(tbody, "กำลังโหลด...");

  fetch(CSV_URL, { cache: "no-store" })
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    })
    .then(text => {
      // แถวแรกเป็นหัวตาราง; Sheet ต่อแถวใหม่ไว้ท้ายสุด จึงกลับลำดับให้ล่าสุดอยู่บน
      const orders = parseCSV(text).slice(1).reverse();
      if (!orders.length) {
        showTableMessage(tbody, "ยังไม่มีรายการสั่งซื้อ");
        return;
      }

      tbody.replaceChildren(...orders.map(order => {
        const tr = createEl("tr");
        // ลำดับคอลัมน์: วันเวลา, ชื่อ, ติดต่อ, สินค้า, ยอดรวม, หมายเหตุ
        for (let col = 0; col < 6; col++) {
          tr.append(createEl("td", "", order[col] || ""));
        }
        return tr;
      }));
    })
    .catch(error => {
      console.error(error);
      showTableMessage(tbody, "โหลดรายการสั่งซื้อไม่สำเร็จ");
    });
}

/* ---------- เริ่มทำงานตามหน้าที่เปิด ---------- */
document.addEventListener("DOMContentLoaded", () => {
  initProductPage();
  initOrderPage();
  initAdminPage();
});
