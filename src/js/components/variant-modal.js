import { cartState } from "../state.js";
import { formatPrice, buildProductWhatsAppUrl, getEffectivePrice } from "../api.js";
import { showToast } from "./toast.js";
import { openCartDrawer } from "./cart-drawer.js";
import { escapeHtml, sanitizeImageUrl } from "../utils/sanitize.js";

let modalOverlay = null;
let keydownBound = false;

export function openVariantModal(product, initial = {}) {
  if (!modalOverlay) {
    modalOverlay = document.createElement("div");
    modalOverlay.id = "variant-modal-overlay";
    modalOverlay.className = "modal-overlay";
    document.body.appendChild(modalOverlay);
  }
  if (!keydownBound) {
    keydownBound = true;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modalOverlay && modalOverlay.classList.contains("is-active")) {
        modalOverlay.classList.remove("is-active");
        document.body.classList.remove("scroll-locked");
      }
    });
  }

  const selectedVariants = {...(initial.selections || {})};
  // No automatic selection: every defined option must be explicitly chosen.

  let quantity = Math.min(10, Math.max(1, Math.trunc(Number(initial.quantity)||1)));
  const safeName = escapeHtml(product.name);
  const safeImg = sanitizeImageUrl(product.images?.[0]);
  const effectivePrice = getEffectivePrice(product);
  const hasSale = product.salePrice !== null && product.salePrice !== undefined && Number(product.salePrice) > 0 && Number(product.salePrice) < Number(product.price);

  modalOverlay.innerHTML = `
    <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-header">
        <h3 id="modal-title" style="font-size: var(--text-base); text-transform: uppercase; font-weight: 800;">Options du produit</h3>
        <button type="button" class="modal-close-btn" id="modal-close-btn" aria-label="Fermer">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <div class="modal-body">
        <div class="modal-product-preview">
          <img src="${safeImg}" alt="${safeName}" class="modal-product-img">
          <div>
            <h4 class="modal-product-title">${safeName}</h4>
            <div class="modal-product-price">
              ${hasSale ? `<span style="text-decoration:line-through;opacity:0.55;margin-right:0.35rem;">${formatPrice(product.price)}$</span>` : ""}
              ${formatPrice(effectivePrice)}$
            </div>
          </div>
        </div>

        ${
          product.variants
            ? Object.entries(product.variants)
                .filter(([, values]) => Array.isArray(values) && values.length > 0)
                .map(([variantName, values], idx) => `
                  <div class="variant-group">
                    <div class="variant-group-label">${escapeHtml(variantName)} : <span data-variant-idx="${idx}" style="color: var(--color-ink);">${escapeHtml(selectedVariants[variantName] || "À choisir")}</span></div>
                    <div class="variant-chips-container" data-variant-name="${escapeHtml(variantName)}" data-variant-idx="${idx}">
                      ${values
                        .map((val) => `
                          <button type="button" class="variant-chip ${String(selectedVariants[variantName] ?? "") === String(val) ? "is-selected" : ""}" aria-pressed="${String(selectedVariants[variantName] ?? "") === String(val)}" data-val="${escapeHtml(val)}">
                            ${escapeHtml(val)}
                          </button>
                        `)
                        .join("")}
                    </div>
                  </div>
                `)
                .join("")
            : ""
        }

        <div class="variant-group">
          <div class="variant-group-label">Quantité</div>
          <div class="quantity-stepper">
            <button type="button" id="modal-qty-minus">-</button>
            <input type="text" id="modal-qty-input" value="${quantity}" readonly>
            <button type="button" id="modal-qty-plus">+</button>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <p id="modal-variant-hint" class="required-variant-hint" aria-live="polite"></p>
        <button type="button" class="btn btn-primary btn-full" id="modal-add-btn">
          ${product.preOrder ? "Pré-commander" : "Ajouter au panier"}
        </button>
        <a id="modal-whatsapp-btn" href="${buildProductWhatsAppUrl(product, selectedVariants)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-full btn-sm">
          Commander directement sur WhatsApp
        </a>
      </div>
    </div>
  `;

  modalOverlay.classList.add("is-active");
  document.body.classList.add("scroll-locked");

  // Close handlers
  const closeModal = () => {
    modalOverlay.classList.remove("is-active");
    document.body.classList.remove("scroll-locked");
  };

  modalOverlay.querySelector("#modal-close-btn")?.addEventListener("click", closeModal);
  modalOverlay.onclick = (e) => {
    if (e.target === modalOverlay) closeModal();
  };

  const addButton = modalOverlay.querySelector("#modal-add-btn");
  const hint = modalOverlay.querySelector("#modal-variant-hint");
  const syncRequiredOptions = () => {
    const missing = Object.entries(product.variants || {}).filter(([name, values]) => Array.isArray(values) && values.length > 0 && !values.some(v => String(v) === String(selectedVariants[name])));
    addButton.disabled = missing.length > 0;
    hint.textContent = missing.length ? "Choisissez : " + missing.map(([name]) => name).join(" · ") : "";
    hint.hidden = !missing.length;
  };
  syncRequiredOptions();

  // Variant chip selections
  modalOverlay.querySelectorAll(".variant-chips-container").forEach((container) => {
    const variantName = container.dataset.variantName;
    const variantIdx = container.dataset.variantIdx;
    container.querySelectorAll(".variant-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        container.querySelectorAll(".variant-chip").forEach((c) => { c.classList.remove("is-selected"); c.setAttribute("aria-pressed","false"); });
        chip.classList.add("is-selected");
        chip.setAttribute("aria-pressed","true");
        const val = chip.dataset.val;
        selectedVariants[variantName] = val;
        syncRequiredOptions();

        const labelEl = modalOverlay.querySelector(`span[data-variant-idx="${variantIdx}"]`);
        if (labelEl) labelEl.textContent = val;

        // Update WhatsApp link
        const waBtn = modalOverlay.querySelector("#modal-whatsapp-btn");
        if (waBtn) waBtn.href = buildProductWhatsAppUrl(product, selectedVariants);
      });
    });
  });

  // Quantity stepper
  const qtyInput = modalOverlay.querySelector("#modal-qty-input");
  modalOverlay.querySelector("#modal-qty-minus")?.addEventListener("click", () => {
    if (quantity > 1) {
      quantity -= 1;
      qtyInput.value = quantity;
    }
  });

  modalOverlay.querySelector("#modal-qty-plus")?.addEventListener("click", () => {
    if (quantity < 10) {
      quantity += 1;
      qtyInput.value = quantity;
    }
  });

  // Add to cart button
  modalOverlay.querySelector("#modal-add-btn")?.addEventListener("click", () => {
    const missing=Object.entries(product.variants||{}).find(([name,values])=>Array.isArray(values)&&values.length>0&&!values.some(v => String(v) === String(selectedVariants[name])));
    if(missing){showToast("Sélectionnez une option : "+missing[0]);[...modalOverlay.querySelectorAll(".variant-chips-container")].find(g=>g.dataset.variantName===missing[0])?.querySelector("button")?.focus();return;}
    if(!cartState.addToCart(product, selectedVariants, quantity)){showToast("Impossible d’ajouter cette pièce. Vérifiez les options.");return;}
    closeModal();
    showToast(cartState.persistence === "memory" ? "Article ajouté pour cette page uniquement : stockage du navigateur indisponible." : `Ajouté au panier : ${product.name} (x${quantity})`);
    openCartDrawer();
  });
}
