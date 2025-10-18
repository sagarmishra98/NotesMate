// script.js

const API_BASE = ""; // same origin

document.addEventListener("DOMContentLoaded", () => {
  initAuthUI();
  loadPDFs();
});

// ---------- Authentication UI ----------
function initAuthUI(){
  const showLoginBtn = document.getElementById("show-login-btn");
  const showRegisterBtn = document.getElementById("show-register-btn");
  const logoutBtn = document.getElementById("logout-btn");
  const modal = document.getElementById("modal");
  const modalTitle = document.getElementById("modal-title");
  const authForm = document.getElementById("auth-form");
  const modalClose = document.getElementById("modal-close");
  const welcome = document.getElementById("welcome");
  const uploadArea = document.getElementById("upload-area");

  // show login
  showLoginBtn.addEventListener("click", () => {
    modalTitle.textContent = "Login";
    authForm.dataset.action = "login";
    modal.style.display = "block";
  });

  // show register
  showRegisterBtn.addEventListener("click", () => {
    modalTitle.textContent = "Register";
    authForm.dataset.action = "register";
    modal.style.display = "block";
  });

  modalClose.addEventListener("click", () => modal.style.display = "none");

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const action = authForm.dataset.action;
    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    if (!username || !password) return alert("Enter username & password");

    try {
      const res = await fetch(`/api/auth/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Auth failed");

      if (action === "login") {
        // server returns token on login
        localStorage.setItem("token", data.token);
        localStorage.setItem("username", data.username || username);
      } else {
        // register -> auto-login by requesting login (best effort)
        alert("Registered! Please login now.");
      }

      modal.style.display = "none";
      updateAuthUI();
      loadPDFs();
    } catch (err) {
      alert("Error: " + (err.message || err));
    }
  });

  logoutBtn.addEventListener("click", () => {
    localStorage.removeItem("token");
    localStorage.removeItem("username");
    updateAuthUI();
  });

  // upload form
  const uploadForm = document.getElementById("upload-form");
  uploadForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fileInput = document.getElementById("pdf-input");
    if (!fileInput.files || !fileInput.files[0]) return alert("Select a PDF first");
    const token = localStorage.getItem("token");
    if (!token) return alert("You must be logged in to upload");

    const form = new FormData();
    form.append("pdf", fileInput.files[0]);

    try {
      const res = await fetch("/api/pdfs", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Upload failed");
      alert("Uploaded: " + (data.file?.originalName || data.file?.filename));
      fileInput.value = "";
      loadPDFs();
    } catch (err) {
      alert("Upload error: " + (err.message || err));
    }
  });

  updateAuthUI();
}

function updateAuthUI(){
  const token = localStorage.getItem("token");
  const username = localStorage.getItem("username");
  document.getElementById("welcome").style.display = token ? "inline" : "none";
  if (token) {
    document.getElementById("welcome").textContent = `Hello, ${username}`;
    document.getElementById("logout-btn").style.display = "inline";
    document.getElementById("show-login-btn").style.display = "none";
    document.getElementById("show-register-btn").style.display = "none";
    document.getElementById("upload-area").style.display = "block";
  } else {
    document.getElementById("welcome").textContent = "";
    document.getElementById("logout-btn").style.display = "none";
    document.getElementById("show-login-btn").style.display = "inline";
    document.getElementById("show-register-btn").style.display = "inline";
    document.getElementById("upload-area").style.display = "none";
  }
}

// ---------- Load and render PDFs ----------
async function loadPDFs(){
  try {
    const res = await fetch("/api/pdfs");
    const files = await res.json();
    const pdfList = document.getElementById("pdf-list");
    pdfList.innerHTML = "";

    if (!Array.isArray(files) || files.length === 0) {
      pdfList.innerHTML = "<li style='color:#333'>No PDFs yet</li>";
      return;
    }

    files.forEach(file => {
      const li = document.createElement("li");
      li.className = "pdf-item";

      const img = document.createElement("img");
      img.src = "/assets/pdf-icon.png";
      img.className = "pdf-icon";

      const a = document.createElement("a");
      a.href = `/pdfs/${encodeURIComponent(file.filename)}`;
      a.textContent = file.originalName || file.filename;
      a.download = file.originalName || file.filename;
      a.className = "pdf-link";
      a.target = "_blank";

      const meta = document.createElement("div");
      meta.style.marginLeft = "auto";
      meta.style.fontSize = "12px";
      meta.style.color = "#333";
      const date = new Date(file.uploadDate);
      meta.innerHTML = `${file.uploader || "unknown"} • ${date.toLocaleString()}`;

      li.appendChild(img);
      li.appendChild(a);
      li.appendChild(meta);
      pdfList.appendChild(li);
    });

  } catch (err) {
    console.error("Error loading PDFs:", err);
    document.getElementById("pdf-list").innerHTML = "<li>Error loading PDFs</li>";
  }
}

// Search function remains same
function searchPDFs() {
  const searchInput = document.getElementById("search-bar").value.toLowerCase();
  const pdfItems = document.querySelectorAll(".pdf-item");

  pdfItems.forEach(item => {
    const fileName = item.textContent.toLowerCase();
    if (fileName.includes(searchInput)) item.style.display = "flex";
    else item.style.display = "none";
  });
}
