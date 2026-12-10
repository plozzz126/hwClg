(() => {
    "use strict";

    const $ = (sel, root = document) => root.querySelector(sel);
    const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = document.documentElement;

    /* ---------- Тема ---------- */
    const themeBtn = $("[data-theme-toggle]");
    if (themeBtn) {
        themeBtn.addEventListener("click", () => {
            const current = root.dataset.theme
                || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
            const next = current === "dark" ? "light" : "dark";
            const apply = () => {
                root.dataset.theme = next;
                try { localStorage.setItem("theme", next); } catch (e) { /* приватный режим */ }
            };
            if (document.startViewTransition && !reduceMotion) document.startViewTransition(apply);
            else apply();
        });
    }

    /* ---------- Шапка: прячется при прокрутке вниз ---------- */
    const header = $("[data-header]");
    let lastY = window.scrollY;
    let ticking = false;
    const onScroll = () => {
        const y = window.scrollY;
        header.classList.toggle("is-scrolled", y > 8);
        const menuOpen = document.body.classList.contains("is-locked");
        if (!menuOpen) header.classList.toggle("is-hidden", y > 320 && y > lastY + 2);
        if (y < lastY - 2) header.classList.remove("is-hidden");
        lastY = y;
        ticking = false;
    };
    window.addEventListener("scroll", () => {
        if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
    }, { passive: true });

    /* ---------- Появление при прокрутке ---------- */
    const revealIO = "IntersectionObserver" in window
        ? new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("is-visible");
                    revealIO.unobserve(entry.target);
                }
            });
        }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 })
        : null;
    const observeReveals = (scope = document) => {
        $$(".reveal:not(.is-visible)", scope).forEach((el) => {
            if (revealIO) revealIO.observe(el); else el.classList.add("is-visible");
        });
    };
    observeReveals();

    /* ---------- Счётчики в hero ---------- */
    $$("[data-count-up]").forEach((el) => {
        const target = parseInt(el.dataset.countUp, 10);
        if (!target || reduceMotion) return;
        const start = performance.now();
        const duration = 1400;
        const tick = (now) => {
            const p = Math.min(1, (now - start) / duration);
            el.textContent = Math.round(target * (1 - Math.pow(1 - p, 4)));
            if (p < 1) requestAnimationFrame(tick);
        };
        el.textContent = "0";
        setTimeout(() => requestAnimationFrame(tick), 600);
    });

    /* ---------- Параллакс карточек в hero ---------- */
    const stage = $("[data-parallax]");
    if (stage && !reduceMotion && matchMedia("(hover: hover)").matches) {
        const cards = $$("[data-depth]", stage);
        const hero = stage.closest(".hero") || stage;
        hero.addEventListener("pointermove", (e) => {
            const r = hero.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width - 0.5;
            const y = (e.clientY - r.top) / r.height - 0.5;
            cards.forEach((card) => {
                const d = Number(card.dataset.depth) * 10;
                card.style.setProperty("--px", `${(-x * d).toFixed(1)}px`);
                card.style.setProperty("--py", `${(-y * d).toFixed(1)}px`);
            });
        });
        hero.addEventListener("pointerleave", () => {
            cards.forEach((card) => { card.style.removeProperty("--px"); card.style.removeProperty("--py"); });
        });
    }

    /* ---------- Подсветка под курсором на карточках ---------- */
    document.addEventListener("pointermove", (e) => {
        const media = e.target.closest && e.target.closest("[data-spotlight]");
        if (!media) return;
        const r = media.getBoundingClientRect();
        media.style.setProperty("--mx", `${e.clientX - r.left}px`);
        media.style.setProperty("--my", `${e.clientY - r.top}px`);
    }, { passive: true });

    /* ---------- Зум фото на странице товара ---------- */
    const zoom = $("[data-zoom]");
    if (zoom && $("img", zoom)) {
        zoom.addEventListener("click", () => zoom.classList.toggle("is-zoomed"));
        zoom.addEventListener("pointermove", (e) => {
            const r = zoom.getBoundingClientRect();
            zoom.style.setProperty("--zx", `${((e.clientX - r.left) / r.width) * 100}%`);
            zoom.style.setProperty("--zy", `${((e.clientY - r.top) / r.height) * 100}%`);
        });
        zoom.addEventListener("pointerleave", () => zoom.classList.remove("is-zoomed"));
    }

    /* ---------- Счётчик количества ---------- */
    $$("[data-stepper]").forEach((stepper) => {
        const input = $("input", stepper);
        $$("[data-step]", stepper).forEach((btn) => {
            btn.addEventListener("click", () => {
                const min = Number(input.min) || 1;
                const max = Number(input.max) || 999;
                const value = (parseInt(input.value, 10) || min) + Number(btn.dataset.step);
                input.value = Math.max(min, Math.min(max, value));
            });
        });
    });

    /* ---------- Автоотправка сортировки ---------- */
    $$("[data-autosubmit]").forEach((el) => el.addEventListener("change", () => el.form.submit()));

    /* ---------- Мобильное меню ---------- */
    const menuToggle = $("[data-menu-toggle]");
    const menu = $("[data-menu]");
    const setMenu = (open) => {
        if (!menuToggle) return;
        menuToggle.setAttribute("aria-expanded", String(open));
        menu.classList.toggle("is-open", open);
        document.body.classList.toggle("is-locked", open);
    };
    if (menuToggle) {
        menuToggle.addEventListener("click", () => setMenu(menuToggle.getAttribute("aria-expanded") !== "true"));
        $$("a", menu).forEach((a) => a.addEventListener("click", () => setMenu(false)));
    }

    /* ---------- Поиск ---------- */
    const search = $("[data-search]");
    const searchInput = search && $("input", search);
    const openSearch = () => {
        search.hidden = false;
        requestAnimationFrame(() => { searchInput.focus(); searchInput.select(); });
    };
    const closeSearch = () => { search.hidden = true; };
    $$("[data-search-open]").forEach((b) => b.addEventListener("click", openSearch));
    $$("[data-search-close]").forEach((b) => b.addEventListener("click", closeSearch));

    /* ---------- Шторка корзины ---------- */
    const drawer = $("[data-drawer]");
    const drawerBody = $("[data-drawer-body]");
    let lastFocus = null;
    const openDrawer = () => {
        lastFocus = document.activeElement;
        // перезапуск анимации элементов списка
        drawer.classList.remove("is-open");
        void drawer.offsetWidth;
        drawer.classList.add("is-open");
        drawer.setAttribute("aria-hidden", "false");
        document.body.classList.add("is-locked");
        setTimeout(() => $(".drawer__head .icon-btn", drawer).focus({ preventScroll: true }), 50);
    };
    const closeDrawer = () => {
        if (!drawer.classList.contains("is-open")) return;
        drawer.classList.remove("is-open");
        drawer.setAttribute("aria-hidden", "true");
        document.body.classList.remove("is-locked");
        if (lastFocus) lastFocus.focus({ preventScroll: true });
    };
    $$("[data-drawer-open]").forEach((el) => el.addEventListener("click", (e) => {
        e.preventDefault();
        openDrawer();
    }));
    drawer.addEventListener("click", (e) => {
        if (e.target.closest("[data-drawer-close]")) closeDrawer();
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            if (search && !search.hidden) closeSearch();
            else if (drawer.classList.contains("is-open")) closeDrawer();
            else setMenu(false);
        }
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
        if (e.key === "/" && !typing && search) { e.preventDefault(); openSearch(); }
    });

    /* ---------- Тосты ---------- */
    const toasts = $("[data-toasts]");
    const dismiss = (toast) => {
        toast.classList.add("is-leaving");
        toast.addEventListener("animationend", () => toast.remove(), { once: true });
    };
    const showToast = (text) => {
        const toast = document.createElement("div");
        toast.className = "toast";
        toast.innerHTML = '<svg><use href="#i-check"/></svg><span></span>';
        toast.lastChild.textContent = text;
        toasts.appendChild(toast);
        setTimeout(() => dismiss(toast), 3200);
    };
    $$("[data-toast]").forEach((t) => setTimeout(() => dismiss(t), 3600));

    /* ---------- Анимация «товар летит в корзину» ---------- */
    const cartTarget = $("[data-cart-target]");
    const flyToCart = (source) => {
        if (!source || reduceMotion || !cartTarget) return Promise.resolve();
        const from = source.getBoundingClientRect();
        const to = cartTarget.getBoundingClientRect();
        if (!from.width || to.bottom < 0) return Promise.resolve();
        const clone = document.createElement("div");
        clone.className = "fly";
        clone.innerHTML = source.innerHTML;
        Object.assign(clone.style, {
            left: `${from.left}px`, top: `${from.top}px`,
            width: `${from.width}px`, height: `${from.height}px`,
        });
        document.body.appendChild(clone);
        const dx = to.left + to.width / 2 - (from.left + from.width / 2);
        const dy = to.top + to.height / 2 - (from.top + from.height / 2);
        const anim = clone.animate([
            { transform: "translate(0, 0) scale(1)", opacity: 1, borderRadius: "20px" },
            { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 80}px) scale(0.55)`, opacity: 1, offset: 0.45 },
            { transform: `translate(${dx}px, ${dy}px) scale(0.06)`, opacity: 0.4, borderRadius: "50%" },
        ], { duration: 850, easing: "cubic-bezier(0.5, 0, 0.3, 1)" });
        return anim.finished.then(() => clone.remove()).catch(() => clone.remove());
    };

    const updateCount = (count) => {
        $$("[data-cart-count]").forEach((el) => {
            el.textContent = count;
            el.classList.toggle("is-empty", count === 0);
            el.classList.remove("is-bump");
            void el.offsetWidth;
            el.classList.add("is-bump");
        });
        if (cartTarget) {
            cartTarget.classList.remove("is-hit");
            void cartTarget.offsetWidth;
            cartTarget.classList.add("is-hit");
        }
    };

    /* ---------- AJAX-формы корзины ---------- */
    document.addEventListener("submit", async (e) => {
        const form = e.target.closest("[data-cart-form]");
        if (!form || !window.fetch) return;
        e.preventDefault();

        const submitter = e.submitter || $("[type=submit]", form);
        const data = new FormData(form, submitter && submitter.name ? submitter : undefined);
        const inDrawer = drawer.contains(form);
        const isAddButton = submitter && submitter.classList.contains("card__add");
        const source = !inDrawer && form.closest(".card, .pdp")
            && $("[data-fly-source], [data-zoom]", form.closest(".card, .pdp"));
        if (submitter && !inDrawer) submitter.classList.add("is-loading");

        try {
            const response = await fetch(form.action, {
                method: "POST",
                body: data,
                headers: { "X-Requested-With": "fetch" },
                credentials: "same-origin",
            });
            if (!response.ok) throw new Error(response.status);
            const json = await response.json();
            if (submitter) submitter.classList.remove("is-loading");

            if (!inDrawer) await flyToCart(source);
            drawerBody.innerHTML = json.drawer;
            updateCount(json.count);

            if (inDrawer) {
                // на странице корзины держим всё в синхроне
                if (document.querySelector(".cart-list")) location.reload();
            } else if (form.hasAttribute("data-open-drawer")) {
                openDrawer();
            } else {
                showToast(json.message);
            }

            if (isAddButton) {
                const label = $("span", submitter);
                submitter.classList.add("is-added");
                const old = label.textContent;
                label.textContent = "Добавлено";
                setTimeout(() => { submitter.classList.remove("is-added"); label.textContent = old; }, 1600);
            }
        } catch (err) {
            if (submitter) submitter.classList.remove("is-loading");
            form.removeAttribute("data-cart-form");
            HTMLFormElement.prototype.submit.call(form); // запасной вариант без JS
        }
    });

    /* ---------- Оформление заказа: живой итог ---------- */
    const checkout = $("[data-checkout]");
    const pricesEl = $("#checkout-prices");
    if (checkout && pricesEl) {
        const prices = JSON.parse(pricesEl.textContent);
        const lines = $("[data-summary-lines]", checkout);
        const totalEl = $("[data-summary-total]", checkout);
        const fmt = (n) => {
            const s = new Intl.NumberFormat("ru-RU", {
                minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2,
            }).format(n);
            return `${s} ₸`;
        };
        let prevTotal = null;
        const recalc = () => {
            let total = 0;
            const items = [];
            $$("[data-item-row]", checkout).forEach((row) => {
                const select = $("select", row);
                const qtyInput = $("input[type=number]", row);
                const price = prices[select.value];
                const qty = Math.max(0, parseInt(qtyInput.value, 10) || 0);
                row.classList.toggle("is-filled", Boolean(price));
                if (!price || !qty) return;
                const name = select.options[select.selectedIndex].text.split(" — ")[0];
                const sum = Number(price) * qty;
                total += sum;
                items.push([`${name} × ${qty}`, fmt(sum)]);
            });
            lines.innerHTML = "";
            if (!items.length) {
                lines.innerHTML = '<li class="summary__placeholder">Выберите товары слева</li>';
            }
            items.forEach(([label, sum]) => {
                const li = document.createElement("li");
                const a = document.createElement("span");
                const b = document.createElement("span");
                a.textContent = label;
                b.textContent = sum;
                li.append(a, b);
                lines.appendChild(li);
            });
            totalEl.textContent = items.length ? fmt(total) : "—";
            if (prevTotal !== null && prevTotal !== total) {
                totalEl.classList.remove("is-flash");
                void totalEl.offsetWidth;
                totalEl.classList.add("is-flash");
            }
            prevTotal = total;
        };
        checkout.addEventListener("input", recalc);
        checkout.addEventListener("change", recalc);
        recalc();
        const submitBtn = $("[data-submit]", checkout);
        checkout.addEventListener("submit", () => submitBtn.classList.add("is-loading"));
        window.addEventListener("pageshow", () => submitBtn.classList.remove("is-loading"));
        const firstError = $(".has-error", checkout);
        if (firstError) firstError.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    }
})();
