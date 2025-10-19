// CONFIG
const sheetCSV = "https://docs.google.com/spreadsheets/d/e/2PACX-1vSZ2CPqQCG2-WkfSO5X04wYhDky9BY5PtRfxQTAMNkNwuORkdSXLvjAHw3ibUK83UITM-CSjPvY7g2r/pub?gid=0&single=true&output=csv";

let map;
let negocios = [];
let markers = [];
let routingControl = null;
let currentSelected = null;

const searchInput = document.getElementById("searchInput");
const suggestionsBox = document.getElementById("suggestions");

function normalizeText(s) {
  if (!s) return "";
  return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function initMap() {
  map = L.map("map").setView([-12.0651, -75.2049], 13);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(map);
  loadSheet();
}

function loadSheet() {
  Papa.parse(sheetCSV, {
    download: true,
    header: true,
    skipEmptyLines: true,
    complete: res => {
      negocios = res.data
        .map(r => ({
          Nombre: (r.Nombre || "").trim(),
          Categoría: (r["Categoría"] || r.Categoria || "").trim(),
          Dirección: (r["Dirección"] || r.Direccion || "").trim(),
          Latitud: parseFloat(r.Latitud || ""),
          Longitud: parseFloat(r.Longitud || ""),
          Contacto: (r.Contacto || "").trim(),
          DESCRIPCION: (r["DESCRIPCION"] || r.Descripcion || "").trim(),
          CANVA: (r["CANVA"] || "").trim(),
          __search: normalizeText(
            `${r.Nombre} ${r["DESCRIPCION"]} ${r.Categoría} ${r.Dirección}`
          ),
        }))
        .filter(n => n.Nombre && !isNaN(n.Latitud) && !isNaN(n.Longitud));

      showAllMarkers();
      setupAutocomplete();
    },
  });
}

function showAllMarkers(list = negocios) {
  markers.forEach(m => map.removeLayer(m.marker));
  markers = [];

  list.forEach(item => {
    const html = `
      <div class="marker-label">
        <img src="https://cdn-icons-png.flaticon.com/512/854/854878.png" />
        <div class="label">${escapeHtml(item.Nombre)}</div>
      </div>`;
    const icon = L.divIcon({ html, className: "", iconSize: [48, 48], iconAnchor: [24, 48] });
    const m = L.marker([item.Latitud, item.Longitud], { icon }).addTo(map);

    m.on("click", () => {
      openSidebar(item);
      map.setView([item.Latitud, item.Longitud], 15, { animate: true });
    });

    markers.push({ item, marker: m });
  });
}

function openSidebar(item) {
  currentSelected = item;
  document.getElementById("bizName").textContent = item.Nombre || "";
  document.getElementById("bizCategory").textContent = item.Categoría || "";
  document.getElementById("bizAddress").textContent = item.Dirección || "";
  document.getElementById("bizContact").textContent = item.Contacto || "";
  document.getElementById("bizDescription").textContent = item.DESCRIPCION || "";

  // Imagen CANVA
  const imgEl = document.getElementById("bizImage");
  if (item.CANVA && item.CANVA.startsWith("http")) {
    imgEl.src = item.CANVA;
    imgEl.style.display = "block";
  } else {
    imgEl.style.display = "none";
  }

  // Contacto
  const contactActions = document.getElementById("contactActions");
  contactActions.innerHTML = "";
  const digits = (item.Contacto || "").replace(/\D/g, "");

  if (digits.length > 0) {
    const call = document.createElement("a");
    call.href = `tel:${digits}`;
    call.className = "contact-btn call-btn";
    call.innerHTML = "📞 Llamar";
    contactActions.appendChild(call);

    const wa = document.createElement("a");
    wa.href = `https://wa.me/${digits}`;
    wa.target = "_blank";
    wa.rel = "noopener";
    wa.className = "contact-btn wa-btn";
    wa.innerHTML = "💬 WhatsApp";
    contactActions.appendChild(wa);
  }

  document.getElementById("gmapsLink").href =
    `https://www.google.com/maps/dir/?api=1&destination=${item.Latitud},${item.Longitud}`;

  document.getElementById("sidebar").classList.remove("closed");
}

document.getElementById("closeSidebar").addEventListener("click", () => {
  document.getElementById("sidebar").classList.add("closed");
  if (routingControl) {
    try { map.removeControl(routingControl); } catch {}
    routingControl = null;
  }
});

function setupAutocomplete() {
  let debounceTimer;
  searchInput.addEventListener("input", e => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => renderSuggestions(normalizeText(e.target.value)), 200);
  });

  document.getElementById("searchBtn").addEventListener("click", () => runSearch(searchInput.value));
  document.getElementById("resetBtn").addEventListener("click", () => {
    searchInput.value = "";
    suggestionsBox.style.display = "none";
    showAllMarkers();
  });
}

function renderSuggestions(q) {
  suggestionsBox.innerHTML = "";
  if (!q) { suggestionsBox.style.display = "none"; return; }
  const matches = negocios.filter(n => n.__search.includes(q)).slice(0, 8);
  if (!matches.length) { suggestionsBox.style.display = "none"; return; }

  matches.forEach(m => {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `<span class="name">${escapeHtml(m.Nombre)}</span><span class="meta">${escapeHtml(m.DESCRIPCION)}</span>`;
    div.addEventListener("click", () => {
      searchInput.value = m.Nombre;
      suggestionsBox.style.display = "none";
      showAllMarkers([m]);
      openSidebar(m);
      map.setView([m.Latitud, m.Longitud], 15);
    });
    suggestionsBox.appendChild(div);
  });

  suggestionsBox.style.display = "block";
}

function runSearch(text) {
  const q = normalizeText(text);
  if (!q) { showAllMarkers(); return; }
  const results = negocios.filter(n => n.__search.includes(q));
  if (!results.length) return alert("No se encontraron resultados para: " + text);
  showAllMarkers(results);
  openSidebar(results[0]);
  map.setView([results[0].Latitud, results[0].Longitud], 14);
}

document.getElementById("routeBtn").addEventListener("click", () => {
  if (!currentSelected) return alert("Seleccione un negocio primero.");
  navigator.geolocation.getCurrentPosition(pos => {
    const user = L.latLng(pos.coords.latitude, pos.coords.longitude);
    const dest = L.latLng(currentSelected.Latitud, currentSelected.Longitud);
    if (routingControl) { try { map.removeControl(routingControl); } catch {} }
    routingControl = L.Routing.control({ waypoints: [user, dest], routeWhileDragging: false }).addTo(map);
  }, err => alert("No se pudo obtener la ubicación: " + err.message));
});

function escapeHtml(text) {
  return text
    ? text.replace(/[&<>"']/g, s => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      }[s]))
    : "";
}

initMap();
