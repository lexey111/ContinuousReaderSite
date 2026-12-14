/* ==========================================================
   ContinuousReader site — main JS
   Vanilla, no dependencies
   ========================================================== */

(function () {
  'use strict';

  // Mark scripting available (the <head> snippet does this too; this is a
  // fallback). Image fade-in / spinner CSS is gated on `.js`.
  document.documentElement.classList.add('js');

  // ----------------------------------------------------------
  // Internationalization
  //
  // Strategy:
  //   - The HTML source carries English content + data-i18n attrs.
  //   - Other languages live in js/i18n.js as key→string maps.
  //   - On apply, we walk [data-i18n] and replace innerHTML when a
  //     translation exists; missing keys fall back to whatever is
  //     in the HTML (i.e. English).
  //   - Page-level keys (<title>, <meta>) are looked up by data-i18n
  //     on those elements too — convention: data-i18n="meta.<page>.title"
  //     on <title>, data-i18n-attr="content:meta.<page>.desc" on
  //     <meta name="description">.
  //   - A ?lang= the link brought (WebReader's Feedback) is taken as the
  //     reader's choice and kept; a user selection persists in
  //     localStorage; otherwise we sniff navigator.language; otherwise English.
  // ----------------------------------------------------------

  const STORAGE_KEY = 'cr-lang';

  function i18nReady() {
    return window.CR_I18N && window.CR_I18N.translations;
  }

  function detectLanguage() {
    if (!i18nReady()) return 'en';
    const supported = window.CR_I18N.supported;

    // 0. Asked by the link that brought the reader here (WebReader's
    //    Feedback sends its own language): taken as the reader's choice.
    try {
      const asked = new URLSearchParams(window.location.search).get('lang');
      if (asked && supported.includes(asked)) {
        try { localStorage.setItem(STORAGE_KEY, asked); } catch (_) { /* unavailable */ }
        return asked;
      }
    } catch (_) { /* no URL API */ }

    // 1. Saved choice
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && supported.includes(saved)) return saved;
    } catch (_) { /* localStorage unavailable */ }

    // 2. Browser preference — try the full chain (e.g. uk-UA → uk)
    const langs = (navigator.languages && navigator.languages.length)
      ? navigator.languages
      : [navigator.language || 'en'];
    for (const tag of langs) {
      const code = (tag || '').toLowerCase().split('-')[0];
      if (supported.includes(code)) return code;
    }

    // 3. Default
    return 'en';
  }

  function lookup(lang, key) {
    const t = window.CR_I18N.translations;
    if (t[lang] && Object.prototype.hasOwnProperty.call(t[lang], key)) {
      return t[lang][key];
    }
    if (t.en && Object.prototype.hasOwnProperty.call(t.en, key)) {
      return t.en[key];
    }
    return null;
  }

  // Brand-name highlighter. Wraps Apple device + platform names in a span
  // so they stand out in body text — particularly important in Cyrillic
  // languages where "Mac" reads as "Мас" with the brain locked into the
  // alphabet of the surrounding text. Listed longest-first so JS regex
  // alternation prefers compound forms.
  const DEVICE_RE = /\b(MacBook Pro|MacBook Air|MacBook|Mac mini|Mac Studio|Mac Pro|macOS|iPadOS|iOS|iMac|Mac|iPad|iPhone)\b/g;
  function wrapDevices(html) {
    // Walk the string alternating tag segments (<...>) and text segments,
    // applying DEVICE_RE only to text. Without this an attribute like
    // data-alt="Mac chapter map" would become data-alt="<span class="dev">Mac</span> chapter map"
    // — the inner double-quote terminates the attribute and the rest renders
    // as visible text.
    return html.replace(/(<[^>]*>)|([^<]+)/g, (m, tag, text) =>
      tag ? tag : text.replace(DEVICE_RE, '<span class="dev">$1</span>')
    );
  }
  function stripTags(html) {
    return html.replace(/<[^>]+>/g, '');
  }

  // The page's language as the site names it: <html lang> says zh-Hans for
  // Chinese (the glyphs), the translations and the labels are keyed zh.
  function pageLang() {
    const tag = document.documentElement.getAttribute('lang') || 'en';
    return tag.toLowerCase().startsWith('zh') ? 'zh' : tag;
  }

  function applyLanguage(lang) {
    if (!i18nReady()) return;

    // Chinese is Simplified: zh-Hans picks the right glyphs and fonts.
    document.documentElement.setAttribute('lang', lang === 'zh' ? 'zh-Hans' : lang);

    // Replace innerHTML (or document.title for <title>) for all marked
    // elements. Wrap device names so they get the brand accent everywhere.
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      const val = lookup(lang, key);
      if (val === null) return;
      if (el.tagName === 'TITLE') {
        document.title = stripTags(val);
      } else {
        let html = wrapDevices(val);
        // The features-page TOC reuses the section-title keys, which end with a
        // period in the heading itself — but a trailing period reads wrong in a
        // nav list. Strip it for TOC links only (headings keep theirs).
        if (el.closest('.features-toc')) html = html.replace(/\.\s*$/, '');
        // A screenshot's callout dot is the element's own child, not part
        // of the translated text: replacing the HTML dropped it, and the
        // changelog stood with two dots of its twelve (2026-11-12).
        const dot = el.querySelector(':scope > .callout-dot');
        el.innerHTML = html;
        if (dot) el.appendChild(dot);
      }
    });

    // Replace specific attributes: data-i18n-attr="attr:key,attr2:key2".
    // Attribute values are plain text — strip any inline HTML from the
    // translation before applying.
    document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      const spec = el.getAttribute('data-i18n-attr');
      spec.split(',').forEach((pair) => {
        const [attr, key] = pair.split(':').map((s) => s.trim());
        if (!attr || !key) return;
        const val = lookup(lang, key);
        if (val !== null) el.setAttribute(attr, stripTags(val));
      });
    });

    // Reflect current language in the picker label + footer state
    const labels = window.CR_I18N.labels;
    document.querySelectorAll('[data-lang-current]').forEach((el) => {
      el.textContent = labels[lang] || lang.toUpperCase();
    });
    document.querySelectorAll('[data-lang]').forEach((el) => {
      el.classList.toggle('is-current', el.getAttribute('data-lang') === lang);
    });

    try { localStorage.setItem(STORAGE_KEY, lang); } catch (_) { /* */ }
    dressReaderLinks();
  }

  function setupLanguagePicker() {
    if (!i18nReady()) return;
    const supported = window.CR_I18N.supported;
    const names = window.CR_I18N.names;
    const labels = window.CR_I18N.labels;

    // Replace the static `<button class="nav-lang">EN</button>` with a
    // proper dropdown if the page has one.
    document.querySelectorAll('.nav-lang').forEach((btn) => {
      // Avoid wrapping twice (e.g. on hot reload)
      if (btn.dataset.langWired === 'true') return;
      btn.dataset.langWired = 'true';
      btn.setAttribute('aria-haspopup', 'listbox');
      btn.setAttribute('aria-expanded', 'false');
      // The usual globe before the label, so the pill reads as «language»
      // whatever language it is showing (user, 27.11.2026).
      btn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M1.5 8h13"/><path d="M8 1.5c1.9 1.8 2.9 4 2.9 6.5S9.9 12.7 8 14.5C6.1 12.7 5.1 10.5 5.1 8S6.1 3.3 8 1.5z"/></svg><span class="nav-lang-label" data-lang-current></span>';
      btn.querySelector('.nav-lang-label').textContent = labels[pageLang()] || 'EN';

      // Build the dropdown panel
      const panel = document.createElement('ul');
      panel.className = 'nav-lang-menu';
      panel.setAttribute('role', 'listbox');
      panel.hidden = true;
      supported.forEach((code) => {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.setAttribute('data-lang', code);
        li.innerHTML = `<span class="nav-lang-code">${labels[code]}</span><span class="nav-lang-name">${names[code]}</span>`;
        li.addEventListener('click', (e) => {
          e.preventDefault();
          applyLanguage(code);
          closeMenu();
        });
        panel.appendChild(li);
      });

      // Place panel as sibling so absolute positioning lines up
      btn.insertAdjacentElement('afterend', panel);

      function openMenu() {
        panel.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        document.addEventListener('click', onDocClick, true);
        document.addEventListener('keydown', onKeyDown, true);
      }
      function closeMenu() {
        panel.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        document.removeEventListener('click', onDocClick, true);
        document.removeEventListener('keydown', onKeyDown, true);
      }
      function onDocClick(e) {
        if (panel.contains(e.target) || btn.contains(e.target)) return;
        closeMenu();
      }
      function onKeyDown(e) {
        if (e.key === 'Escape') { closeMenu(); btn.focus(); }
      }

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (panel.hidden) openMenu(); else closeMenu();
      });
    });

    // Footer language list — bind clicks to whichever <a data-lang> exists
    document.querySelectorAll('.footer [data-lang]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        applyLanguage(el.getAttribute('data-lang'));
      });
    });
  }

  // Apply language ASAP so the page doesn't flash English first when a
  // user has selected another. We also re-apply on full DOMContentLoaded
  // to catch elements added after initial parse.
  const initialLang = detectLanguage();
  if (i18nReady()) applyLanguage(initialLang);

  // ----------------------------------------------------------
  // Sticky nav border on scroll
  // ----------------------------------------------------------
  function setupStickyNav() {
    const nav = document.getElementById('nav');
    if (!nav) return;
    const onScroll = () => {
      nav.classList.toggle('scrolled', window.scrollY > 20);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // ----------------------------------------------------------
  // Mobile nav — inject a hamburger that toggles the destination links
  // (<=1200px, the width where five of them stop fitting beside the
  // wordmark — the number lives in css/style.css too, move both
  // together). The links are wrapped in `.nav-menu` so the hamburger
  // toggles ONLY them; the language button stays visible beside the
  // hamburger. Done in JS so it lands on every page.
  // ----------------------------------------------------------
  function setupMobileNav() {
    const nav = document.getElementById('nav');
    if (!nav) return;
    const links = nav.querySelector('.nav-links');
    if (!links || nav.querySelector('.nav-toggle')) return;

    // Wrap the <a> links in .nav-menu (leaving the .nav-lang button in place)
    let menu = links.querySelector('.nav-menu');
    if (!menu) {
      menu = document.createElement('div');
      menu.className = 'nav-menu';
      menu.id = 'nav-menu';
      Array.from(links.querySelectorAll(':scope > a')).forEach((a) => menu.appendChild(a));
      links.insertBefore(menu, links.firstChild);
    }
    // On a phone the brand's second line is hidden: the WebReader door
    // moves into the menu, last (the wide screen hides this copy).
    const read = nav.querySelector('.nav-read');
    if (read && !menu.querySelector('.nav-read-menu')) {
      // A menu item says the name alone, like its neighbours.
      const door = document.createElement('a');
      door.href = read.getAttribute('href');
      door.className = 'nav-read nav-read-menu';
      door.textContent = 'WebReader';
      menu.appendChild(door);
    }

    const btn = document.createElement('button');
    btn.className = 'nav-toggle';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'nav-menu');
    btn.innerHTML = '<span></span><span></span><span></span>';
    links.appendChild(btn);

    function close() {
      nav.classList.remove('nav-open');
      btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', onDoc, true);
      document.removeEventListener('keydown', onKey, true);
    }
    function open() {
      nav.classList.add('nav-open');
      btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('click', onDoc, true);
      document.addEventListener('keydown', onKey, true);
    }
    // Close on any tap outside the dropdown + toggle — including the language
    // button, so opening the language menu dismisses this one (they share the
    // same right-edge anchor and would otherwise overlap).
    function onDoc(e) { if (!menu.contains(e.target) && !btn.contains(e.target)) close(); }
    function onKey(e) { if (e.key === 'Escape') { close(); btn.focus(); } }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (nav.classList.contains('nav-open')) close(); else open();
    });
    // Tapping a destination link closes the menu (harmless on navigation).
    menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', close));
    // Resizing back up to desktop should never leave it stuck open.
    window.addEventListener('resize', () => { if (window.innerWidth > 1200) close(); }, { passive: true });
  }

  // ----------------------------------------------------------
  // Reveal sections on scroll
  // ----------------------------------------------------------
  function setupReveal() {
    const reveals = document.querySelectorAll('.reveal');
    if (reveals.length && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('in-view');
              io.unobserve(entry.target);
            }
          });
        },
        // threshold 0, not 0.05: a share of a TALL section (the changelog is
        // one section, thousands of pixels) is never in the viewport at load,
        // and the page opened blank until the reader scrolled (2026-09-24).
        { threshold: 0, rootMargin: '0px 0px -50px 0px' }
      );
      reveals.forEach((el) => io.observe(el));
    } else {
      reveals.forEach((el) => el.classList.add('in-view'));
    }
  }

  // ----------------------------------------------------------
  // Lightbox for screenshots
  //
  // Triggered by clicking on any .screenshot or .screenshot-frame
  // that contains an <img>. Uses native <dialog> element.
  // Empty placeholders (no img) are skipped.
  // ----------------------------------------------------------
  function setupLightbox() {
    let dialog = document.getElementById('lightbox-dialog');

    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'lightbox-dialog';
      dialog.className = 'lightbox';
      dialog.innerHTML = `
        <button type="button" class="lightbox-close" aria-label="Close">Close (Esc)</button>
        <div class="lightbox-spinner" aria-hidden="true"></div>
        <div class="lightbox-content">
          <img alt="" />
        </div>
      `;
      document.body.appendChild(dialog);

      const closeBtn = dialog.querySelector('.lightbox-close');
      const content = dialog.querySelector('.lightbox-content');

      closeBtn.addEventListener('click', () => dialog.close());
      content.addEventListener('click', () => dialog.close());

      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) dialog.close();
      });
      // Re-fit on resize while open.
      window.addEventListener('resize', () => { if (dialog.open) fitLightboxImage(); });
    }

    // Size the image to min(natural, viewport) — NEVER upscale past 100% of the
    // image's own pixels (a screenshot enlarged beyond its size looks soft).
    function fitLightboxImage() {
      const img = dialog.querySelector('img');
      const nw = img.naturalWidth, nh = img.naturalHeight;
      if (!nw || !nh) return;
      const availW = window.innerWidth - 80;   // matches .lightbox-content padding (40*2)
      const availH = window.innerHeight - 80;
      const scale = Math.min(1, availW / nw, availH / nh);
      img.style.width = Math.round(nw * scale) + 'px';
      img.style.height = Math.round(nh * scale) + 'px';
    }

    const dialogImg = dialog.querySelector('img');

    // Open with a spinner and only reveal the image once it has fully decoded —
    // so the previously-opened image never flashes while the new one downloads,
    // and a partially-loaded (progressive) image never shows.
    function openLightbox(src, alt) {
      if (typeof dialog.showModal !== 'function') {
        window.open(src, '_blank');
        return;
      }
      dialogImg.classList.remove('is-loaded'); // hide old image immediately (opacity 0)
      dialog.classList.add('is-loading');      // show spinner
      dialog.showModal();

      // Point the (hidden) img at the new src and reveal only once it has fully
      // decoded — so neither the old image nor a partially-painted new one
      // flashes. The img is opacity 0 the whole time it's decoding.
      dialogImg.alt = alt || '';
      dialogImg.src = src;
      const reveal = () => {
        fitLightboxImage();                    // cap at 100% of natural size
        dialog.classList.remove('is-loading');
        requestAnimationFrame(() => dialogImg.classList.add('is-loaded')); // fade in
      };
      if (dialogImg.decode) {
        dialogImg.decode().then(reveal).catch(reveal);
      } else {
        dialogImg.onload = reveal;
        dialogImg.onerror = reveal;
      }
    }

    document.querySelectorAll('.screenshot, .screenshot-frame, .device-shot').forEach((frame) => {
      const img = frame.querySelector('img');
      if (!img) {
        frame.style.cursor = 'default';
        return;
      }
      frame.addEventListener('click', (e) => {
        e.preventDefault();
        openLightbox(img.dataset.full || img.src, img.alt);
      });
    });

    // Delegated, not bound per dot: switching the language re-renders the
    // translated elements' innerHTML, and dots inside them are new nodes —
    // per-node listeners died with the old ones (seen in ru, 2026-09-11).
    document.addEventListener('click', (e) => {
      const dot = e.target.closest && e.target.closest('.callout-dot[data-screenshot]');
      if (!dot) return;
      e.preventDefault();
      openLightbox(dot.dataset.screenshot, dot.dataset.alt);
    });
  }

  // ----------------------------------------------------------
  // Inline screenshots: fade in once decoded (spinner shows via CSS until
  // .is-loaded). width/height attrs already reserve the box (no layout shift).
  // ----------------------------------------------------------
  function setupImageFade() {
    const imgs = document.querySelectorAll('.screenshot img, .screenshot-frame img, .device-shot img');
    imgs.forEach((img) => {
      const reveal = () => img.classList.add('is-loaded');
      // Reveal only once FULLY decoded (decode() resolves when the bitmap is
      // ready to paint atomically) — otherwise the fade runs while the PNG
      // paints in bands top-to-bottom. Wait for load first so lazy images
      // aren't forced to fetch early.
      const decodeThenReveal = () => {
        if (img.decode) { img.decode().then(reveal).catch(reveal); }
        else { reveal(); }
      };
      if (img.complete && img.naturalWidth > 0) {
        decodeThenReveal();
        return;
      }
      img.addEventListener('load', decodeThenReveal);
      img.addEventListener('error', reveal); // reveal (broken) rather than spin forever
    });
  }

  // ----------------------------------------------------------
  // Features-page right-side TOC: scroll-spy that marks the currently-
  // visible section/subsection in the sidebar. Targets follow the
  // <id-prefix>-<name> convention injected into features.html (s1, s1-themes,
  // s2-translate, etc.). Subsection list nests under its parent <li> and
  // only renders when the parent has .active — keeps the sidebar compact.
  // ----------------------------------------------------------
  function setupFeaturesTOC() {
    const toc = document.querySelector('.features-toc');
    if (!toc) return;

    const linkById = new Map();
    toc.querySelectorAll('a[href^="#"]').forEach((a) => {
      linkById.set(a.getAttribute('href').slice(1), a);
    });

    // Smooth-scroll on TOC link click, with an offset for the sticky nav.
    toc.querySelectorAll('a[href^="#"]').forEach((a) => {
      a.addEventListener('click', (e) => {
        const id = a.getAttribute('href').slice(1);
        const el = document.getElementById(id);
        if (!el) return;
        e.preventDefault();
        const top = el.getBoundingClientRect().top + window.scrollY - 80;
        window.scrollTo({ top, behavior: 'smooth' });
        history.replaceState(null, '', '#' + id);
      });
    });

    // Collect anchor targets in document order.
    const targets = Array.from(document.querySelectorAll('[id]')).filter((el) =>
      /^s\d+(-[\w-]+)?$/.test(el.id)
    );

    function updateActive() {
      const offset = 200; // px from viewport top — counts as "passed"
      let activeSection = null;
      let activeSub = null;

      for (const el of targets) {
        const top = el.getBoundingClientRect().top;
        if (top - offset <= 0) {
          if (el.id.includes('-')) activeSub = el.id;
          else { activeSection = el.id; activeSub = null; }
        } else {
          break;
        }
      }

      toc.querySelectorAll('.active').forEach((el) => el.classList.remove('active'));

      if (activeSection) {
        const link = linkById.get(activeSection);
        if (link) {
          link.classList.add('active');
          const li = link.closest('li');
          if (li) li.classList.add('active');
        }
      }
      if (activeSub) {
        const subLink = linkById.get(activeSub);
        if (subLink) subLink.classList.add('active');
        // Also light up the parent section.
        const parentId = activeSub.split('-')[0];
        const parentLink = linkById.get(parentId);
        if (parentLink) {
          parentLink.classList.add('active');
          const li = parentLink.closest('li');
          if (li) li.classList.add('active');
        }
      }
    }

    let scheduled = false;
    function onScroll() {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        updateActive();
        scheduled = false;
      });
    }

    updateActive();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
  }

  // ----------------------------------------------------------
  // Light: Auto (the system's), Day or Night. The head's snippet sets
  // html[data-theme] before the first paint; this key cycles it. The
  // reading room has a night picture of its own.
  // ----------------------------------------------------------
  const THEME_KEY = 'cr-theme';
  const THEME_ICONS = {
    auto: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><path class="fill" d="M12 4.5a7.5 7.5 0 0 1 0 15z"/></svg>',
    day: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5"/></svg>',
    night: '<svg viewBox="0 0 24 24"><path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z"/></svg>',
  };
  const systemNight = window.matchMedia('(prefers-color-scheme: dark)');

  function currentTheme() {
    const t = document.documentElement.dataset.theme;
    return t === 'day' || t === 'night' ? t : 'auto';
  }
  function isNight() {
    const t = currentTheme();
    return t === 'night' || (t === 'auto' && systemNight.matches);
  }
  // WebReader opens in the site's language and light: its links carry
  // them (?lang=ru&light=night); the reader takes them and drops them
  // from its address.
  function dressReaderLinks() {
    // The tag itself: WebReader knows Chinese as zh-Hans.
    const lang = document.documentElement.getAttribute('lang') || 'en';
    const light = currentTheme();
    document.querySelectorAll('a[href^="https://read.continuousreader.app"]').forEach((a) => {
      const url = new URL(a.getAttribute('href'));
      url.searchParams.set('lang', lang);
      // The site's night is twilight; WebReader's is black (its twilight
      // is «dusk»).
      url.searchParams.set('light', light === 'night' ? 'dusk' : light);
      a.setAttribute('href', url.toString());
      // The reader in a window of its own: the site stays where it was
      // (user, 27.11.2026).
      a.target = '_blank';
      a.rel = 'noopener';
    });
  }

  // Books open in WebReader? A hidden frame of the reader's own (peek.html)
  // answers with a number, inside the browser; then the header's door
  // reads «Back to your reading?» (user, 27.11.2026). Nothing is sent.
  function askReader() {
    const door = document.querySelector('.nav-read [data-i18n]');
    if (!door) return;
    const local = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
    const reader = local ? 'http://127.0.0.1:8643' : 'https://read.continuousreader.app';
    const frame = document.createElement('iframe');
    frame.src = reader + '/peek.html';
    frame.hidden = true;
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    const done = () => { window.removeEventListener('message', heard); frame.remove(); };
    function heard(event) {
      if (event.origin !== reader || event.data?.type !== 'webreader-books') return;
      if (event.data.count > 0) {
        door.setAttribute('data-i18n', 'nav.readOn');
        const words = i18nReady() ? lookup(pageLang(), 'nav.readOn') : null;
        if (words) door.innerHTML = words;
      }
      done();
    }
    window.addEventListener('message', heard);
    setTimeout(done, 8000);
    document.body.appendChild(frame);
  }

  function dressRooms() {
    const night = isNight();
    document.querySelectorAll('img[src*="img/rooms/library-"]').forEach((img) => {
      const want = night ? 'library-dark' : 'library-sepia';
      img.src = img.getAttribute('src').replace(/library-(sepia|dark|light)/, want);
    });
  }
  // Three keys side by side, the chosen one lit: a single key that cycled
  // auto → day → night changed nothing on its first press when auto was
  // already day (user, 27.11.2026).
  function setupTheme() {
    const lang = document.querySelector('.nav-lang');
    if (!lang) return;
    const group = document.createElement('div');
    group.className = 'nav-theme';
    group.setAttribute('role', 'radiogroup');
    const keys = ['auto', 'day', 'night'].map((t) => {
      const key = document.createElement('button');
      key.type = 'button';
      key.dataset.theme = t;
      key.setAttribute('role', 'radio');
      key.innerHTML = THEME_ICONS[t];
      key.setAttribute('data-i18n-attr', `title:nav.theme.${t},aria-label:nav.theme.${t}`);
      const words = i18nReady() ? lookup(pageLang(), `nav.theme.${t}`) : null;
      if (words) { key.title = stripTags(words); key.setAttribute('aria-label', stripTags(words)); }
      key.addEventListener('click', () => choose(t));
      group.appendChild(key);
      return key;
    });
    function show() {
      const now = currentTheme();
      for (const key of keys) key.setAttribute('aria-checked', String(key.dataset.theme === now));
    }
    function choose(next) {
      if (next === 'auto') delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = next;
      try {
        if (next === 'auto') localStorage.removeItem(THEME_KEY);
        else localStorage.setItem(THEME_KEY, next);
      } catch (_) { /* */ }
      show();
      dressRooms();
      dressReaderLinks();
    }
    systemNight.addEventListener('change', dressRooms);
    lang.parentNode.insertBefore(group, lang);
    show();
    dressRooms();
  }

  // ----------------------------------------------------------
  // Boot
  // ----------------------------------------------------------
  function boot() {
    (window.requestIdleCallback || ((f) => setTimeout(f, 600)))(askReader);
    // Re-apply language now that all elements are parsed
    const lang = detectLanguage();
    if (i18nReady()) applyLanguage(lang);
    setupLanguagePicker();
    setupTheme();
    // Re-run once more so the freshly-built dropdown items pick up
    // the .is-current marker and label.
    if (i18nReady()) applyLanguage(lang);
    setupStickyNav();
    setupMobileNav();
    setupReveal();
    setupLightbox();
    setupImageFade();
    setupFeaturesTOC();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})();
