/* ============================================
   广州实验中学官网 — 交互脚本
   ============================================ */
(function () {
  'use strict';

  /* ===== 校标头部滚动效果 ===== */
  const brandHeader = document.querySelector('.brand-header');
  if (brandHeader) {
    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          if (window.scrollY > 50) {
            brandHeader.classList.add('scrolled');
          } else {
            brandHeader.classList.remove('scrolled');
          }
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ===== 滚动渐入动画 ===== */
  const revealElements = document.querySelectorAll('.reveal');
  if (revealElements.length > 0 && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry, index) => {
        if (entry.isIntersecting) {
          setTimeout(() => {
            entry.target.classList.add('visible');
          }, index * 80);
          observer.unobserve(entry.target);
        }
      });
    }, {
      threshold: 0.1,
      rootMargin: '0px 0px -50px 0px'
    });
    revealElements.forEach(el => observer.observe(el));
  } else {
    revealElements.forEach(el => el.classList.add('visible'));
  }

  /* ===== 图片懒加载：模糊占位 + 渐清晰 + 提前300px加载 ===== */
  (function initLazyImages() {
    const LAZY_SELECTOR = '.news-card-thumb, .split-image img, .facility-grid img, .campus-gallery img, .feature-card .card-image img';
    const TRANSPARENT_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

    function setupImage(img) {
      if (img.dataset.lazySetup) return;
      img.dataset.lazySetup = '1';
      img.classList.add('lazy-img');
      // 把真实src移到data-src，用透明GIF占位（避免broken icon）
      if (img.getAttribute('src') && !img.dataset.src) {
        img.dataset.src = img.getAttribute('src');
        img.src = TRANSPARENT_GIF;
      }
    }

    function loadImage(img) {
      const src = img.dataset.src;
      if (!src) {
        img.classList.add('loaded');
        return;
      }
      img.removeAttribute('data-src');
      // 用Image对象预加载，确保已缓存图片也能触发load回调
      const preloader = new Image();
      preloader.onload = preloader.onerror = () => {
        img.src = src;
        img.classList.add('loaded');
      };
      preloader.src = src;
    }

    function isNearViewport(img) {
      const rect = img.getBoundingClientRect();
      return rect.top < window.innerHeight + 300 && rect.bottom > -300;
    }

    if (!('IntersectionObserver' in window)) {
      document.querySelectorAll(LAZY_SELECTOR).forEach(img => {
        setupImage(img);
        loadImage(img);
      });
      return;
    }

    const imgObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          loadImage(entry.target);
          imgObserver.unobserve(entry.target);
        }
      });
    }, {
      rootMargin: '300px 0px',
      threshold: 0.01
    });

    function observeImages(scope) {
      const root = scope || document;
      root.querySelectorAll(LAZY_SELECTOR).forEach(img => {
        setupImage(img);
        // 首屏或附近的图片立即加载，不等Observer异步回调
        if (isNearViewport(img)) {
          loadImage(img);
        } else {
          imgObserver.observe(img);
        }
      });
    }

    // 初始加载
    observeImages();

    // 暴露给新闻动态渲染后调用
    window.observeLazyImages = observeImages;
  })();

  /* ===== 新闻动态：读取静态 news.json ===== */
  const newsGrid = document.getElementById('newsGrid');
  if (newsGrid) {
    const MAX_ARTICLES = 1;
    const CACHE_KEY = 'gzsyzx_news_cache_v2';
    const CACHE_EXPIRE = 30 * 60 * 1000;
    // 清掉旧版缓存（旧版 thumb 是微信远程图，会触发防盗链占位图）
    try { localStorage.removeItem('gzsyzx_news_cache'); } catch (e) {}

    function escapeHtml(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function safeLink(value) {
      const url = String(value || '').trim();
      if (!url) return '';
      if (/^https?:\/\//i.test(url) || url.startsWith('/')) return url;
      return '';
    }

    function normalizeArticles(value) {
      if (!Array.isArray(value)) return [];
      return value.filter(item => item && typeof item === 'object');
    }

    function renderNews(articles) {
      articles = normalizeArticles(articles);
      if (articles.length === 0) {
        newsGrid.innerHTML = '<div class="news-error">暂无文章</div>';
        return;
      }
      newsGrid.innerHTML = articles.map(a => {
        // 只使用站内缩略图，避免微信图片防盗链占位图（"此图片来自微信公众号..."）
        const thumbUrl = (a.thumb && a.thumb.startsWith('/')) ? a.thumb : '';
        const href = safeLink(a.link) || '#';
        const title = escapeHtml(a.title);
        // 图片和文字分开：点图片只开灯箱，点文字才跳原文
        return `
        <div class="news-card">
          ${thumbUrl ? `<div class="news-card-media"><img class="news-card-thumb" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-src="${escapeHtml(thumbUrl)}" alt="${title}" referrerpolicy="no-referrer" onerror="this.style.display='none'" /></div>` : ''}
          <a class="news-card-link" href="${escapeHtml(href)}" target="_blank" rel="noopener">
            <div class="news-card-body">
              ${a.date ? `<div class="news-card-date">${escapeHtml(a.date)}</div>` : ''}
              <h3 class="news-card-title">${title}</h3>
              ${a.desc ? `<p class="news-card-desc">${escapeHtml(a.desc)}</p>` : ''}
            </div>
          </a>
        </div>`;
      }).join('');
      // 处理动态生成的懒加载图片
      if (window.observeLazyImages) {
        window.observeLazyImages(newsGrid);
      }
      // 新闻图同样支持“点图看大图、点文字跳原文”
      // 灯箱初始化在同一轮脚本末尾，缓存命中时这里可能还没挂上，延后到下一轮再绑
      if (window.bindLightboxImages) {
        window.bindLightboxImages();
      } else {
        setTimeout(() => {
          if (window.bindLightboxImages) window.bindLightboxImages();
        }, 0);
      }
    }

    function getCache() {
      try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!Array.isArray(data.articles) || !data.time) return null;
        return data;
      } catch (e) { return null; }
    }

    function setCache(articles) {
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          articles: articles,
          time: Date.now()
        }));
      } catch (e) {}
    }

    function isSameArticles(a, b) {
      if (!a || !b || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        const x = a[i] || {};
        const y = b[i] || {};
        if (x.link !== y.link || x.title !== y.title || x.date !== y.date ||
            x.desc !== y.desc || x.thumb !== y.thumb) {
          return false;
        }
      }
      return true;
    }

    async function loadNews() {
      const cache = getCache();
      const cacheFresh = cache && cache.articles.length > 0 &&
        (Date.now() - cache.time) < CACHE_EXPIRE;

      // 缓存新鲜：先立即显示；过期则先显示加载态，避免展示过时内容
      if (cacheFresh) {
        renderNews(cache.articles);
      } else {
        newsGrid.innerHTML = '<div class="news-loading">正在加载最新文章...</div>';
      }

      // 读取静态 news.json
      let timer = null;
      try {
        const options = { cache: 'no-cache' };
        if (typeof AbortController !== 'undefined') {
          const controller = new AbortController();
          options.signal = controller.signal;
          timer = setTimeout(() => controller.abort(), 8000);
        }
        const res = await fetch('/news.json', options);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const articles = normalizeArticles(data.articles)
          .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
          .slice(0, MAX_ARTICLES);
        if (articles.length > 0) {
          // 和缓存逐字段对比，标题/摘要/封面变化也要更新
          if (!isSameArticles(articles, cache?.articles)) {
            renderNews(articles);
          }
          setCache(articles);
        }
      } catch (e) {
        console.warn('新闻读取失败:', e.message);
        // 读取失败时退回缓存（即使已过期），没有缓存才显示暂无文章
        if (cache && cache.articles.length > 0) {
          renderNews(cache.articles);
        } else {
          newsGrid.innerHTML = '<div class="news-error">暂无文章</div>';
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    loadNews();
  }

  /* ===== 图片点击放大预览（FLIP动画） ===== */
  (function initLightbox() {
    const overlay = document.createElement('div');
    overlay.className = 'lightbox-overlay';
    overlay.innerHTML = '<img class="lightbox-img" alt="" />';
    document.body.appendChild(overlay);

    const lightboxImg = overlay.querySelector('.lightbox-img');
    let scrollPos = 0;
    let originRect = null;
    let isAnimating = false;

    function getFullscreenRect(imgEl) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxW = vw * 0.92;
      const maxH = vh * 0.88;
      // 直接用页面上已加载的原图尺寸，不用新建Image对象
      let natW = imgEl.naturalWidth || imgEl.offsetWidth;
      let natH = imgEl.naturalHeight || imgEl.offsetHeight;
      let w = maxW, h = maxH;
      if (natW && natH) {
        const ratio = natW / natH;
        if (maxW / ratio > maxH) {
          h = maxH;
          w = maxH * ratio;
        } else {
          w = maxW;
          h = maxW / ratio;
        }
      }
      return {
        left: (vw - w) / 2,
        top: (vh - h) / 2,
        width: w,
        height: h
      };
    }

    function applyRect(rect) {
      lightboxImg.style.left = rect.left + 'px';
      lightboxImg.style.top = rect.top + 'px';
      lightboxImg.style.width = rect.width + 'px';
      lightboxImg.style.height = rect.height + 'px';
    }

    function open(imgEl) {
      if (isAnimating) return;
      isAnimating = true;
      scrollPos = window.scrollY || window.pageYOffset;
      originRect = imgEl.getBoundingClientRect();

      // 优先用data-src（懒加载未完成时），否则用src
      const realSrc = imgEl.dataset.src || imgEl.src;
      lightboxImg.src = realSrc;
      lightboxImg.alt = imgEl.alt || '';

      // 先禁用过渡，瞬间放到小图位置
      lightboxImg.style.transition = 'none';
      applyRect(originRect);
      void lightboxImg.offsetWidth;
      lightboxImg.style.transition = '';

      // 同时启动：背景模糊 + 图片放大
      overlay.classList.add('active');
      document.body.style.overflow = 'hidden';
      const target = getFullscreenRect(imgEl);
      applyRect(target);
      setTimeout(() => { isAnimating = false; }, 350);
    }

    function close() {
      if (isAnimating || !originRect) return;
      isAnimating = true;
      // 同时启动：图片缩回 + 背景变清晰
      applyRect(originRect);
      overlay.classList.remove('active');
      setTimeout(() => {
        document.body.style.overflow = '';
        window.scrollTo(0, scrollPos);
        lightboxImg.removeAttribute('src');
        lightboxImg.style.left = '';
        lightboxImg.style.top = '';
        lightboxImg.style.width = '';
        lightboxImg.style.height = '';
        originRect = null;
        isAnimating = false;
      }, 350);
    }

    overlay.addEventListener('click', () => close());

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay.classList.contains('active')) close();
    });

    function bindImages() {
      document.querySelectorAll('main img, .content-block img, .campus-gallery img, .facility-grid img, .split-image, .facility-item, .feature-card').forEach(el => {
        if (el.dataset.lightboxBound) return;
        el.dataset.lightboxBound = '1';
        const img = el.tagName === 'IMG' ? el : el.querySelector('img');
        if (!img) return;
        el.style.cursor = 'zoom-in';
        el.addEventListener('click', (e) => {
          e.preventDefault();
          open(img);
        });
      });
    }

    bindImages();
    window.bindLightboxImages = bindImages;
    setTimeout(bindImages, 2000);
  })();

  /* ===== 节假日倒计时（免费API + 写死兜底） ===== */
  (function initHolidayCountdown() {
    const container = document.getElementById('holidayCountdown');
    if (!container) return;

    // 兜底数据（API加载失败时用）
    const fallbackHolidays = [
      { name: '中秋节', en: 'Mid-Autumn Festival', date: '2026-09-25' },
      { name: '国庆节', en: 'National Day', date: '2026-10-01' },
      { name: '元旦', en: "New Year's Day", date: '2027-01-01' },
      { name: '春节', en: 'Spring Festival', date: '2027-02-06' },
      { name: '清明节', en: 'Qingming Festival', date: '2027-04-05' },
      { name: '劳动节', en: 'Labour Day', date: '2027-05-01' },
      { name: '端午节', en: 'Dragon Boat Festival', date: '2027-06-09' },
      { name: '中秋节', en: 'Mid-Autumn Festival', date: '2027-09-15' },
      { name: '国庆节', en: 'National Day', date: '2027-10-01' },
    ];

    let currentHolidays = fallbackHolidays;

    function render(holidays) {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      let nextHoliday = null;
      const sortedHolidays = holidays.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
      for (const h of sortedHolidays) {
        const hDate = new Date(h.date + 'T00:00:00');
        if (hDate >= today) {
          nextHoliday = h;
          break;
        }
      }

      if (!nextHoliday) {
        container.style.display = 'none';
        return;
      }

      const hDate = new Date(nextHoliday.date + 'T00:00:00');
      const diffMs = hDate - now;

      // 根据时间差自动切换单位：天 → 小时 → 分钟
      let value, unit, enUnit;
      if (diffMs >= 86400000) {
        value = Math.ceil(diffMs / 86400000);
        unit = '天';
        enUnit = 'DAYS';
      } else if (diffMs >= 3600000) {
        value = Math.ceil(diffMs / 3600000);
        unit = '小时';
        enUnit = 'HOURS';
      } else {
        value = Math.max(0, Math.ceil(diffMs / 60000));
        unit = '分钟';
        enUnit = 'MINUTES';
      }

      const eventEl = document.getElementById('countdownEvent');
      const daysEl = document.getElementById('countdownDays');
      const unitEl = document.getElementById('countdownUnit');
      const enEventEl = document.getElementById('countdownEnEvent');
      const enDaysEl = document.getElementById('countdownEnDays');
      const enUnitEl = document.getElementById('countdownEnUnit');

      if (eventEl) eventEl.textContent = '距' + nextHoliday.name;
      if (daysEl) daysEl.textContent = value;
      if (unitEl) unitEl.textContent = unit;
      const enName = String(nextHoliday.en || nextHoliday.name || '');
      if (enEventEl) enEventEl.textContent = 'THE ' + enName.toUpperCase() + ' WILL COME';
      if (enDaysEl) enDaysEl.textContent = value;
      if (enUnitEl) enUnitEl.textContent = enUnit;

      alignCountdown();
    }

    function alignCountdown() {
      const remainSpan = document.querySelector('.we-stage-role-top-left-left span');
      const role = document.querySelector('.we-stage-role');
      const bottom = document.querySelector('.we-stage-role-bottom');
      if (remainSpan && role && bottom) {
        const a = remainSpan.getBoundingClientRect().left;
        const b = role.getBoundingClientRect().left;
        bottom.style.marginLeft = (a - b) + 'px';
      }
    }

    // 先用兜底数据立即显示
    render(fallbackHolidays);

    // 从免费CDN加载节假日数据（holiday-calendar项目，jsDelivr，无需key）
    // 同时取当年和下一年，避免跨年后倒计时没有数据
    const CACHE_KEY = 'gzsyzx_holidays_v3';
    const API_BASE = 'https://cdn.jsdelivr.net/gh/cg-zhou/holiday-calendar@main/data/CN/';

    function readCache() {
      try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed.data) || !parsed.time) return null;
        return parsed;
      } catch (e) { return null; }
    }

    function writeCache(data) {
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ data: data, time: Date.now() }));
      } catch (e) {}
    }

    function normalizeYear(data) {
      const seen = Object.create(null);
      const list = [];
      (data.dates || []).forEach(d => {
        if (d.type !== 'public_holiday' || !d.name_cn || !d.date) return;
        const key = d.name_cn + '|' + d.date.slice(0, 4);
        if (seen[key]) return;
        seen[key] = true;
        list.push({ name: d.name_cn, en: d.name_en || d.name_cn, date: d.date });
      });
      return list;
    }

    function mergeWithFallback(list) {
      const seen = Object.create(null);
      const merged = [];
      list.forEach(h => {
        const key = h.name + '|' + String(h.date).slice(0, 4);
        if (seen[key]) return;
        seen[key] = true;
        merged.push(h);
      });
      fallbackHolidays.forEach(h => {
        const key = h.name + '|' + h.date.slice(0, 4);
        if (seen[key]) return;
        seen[key] = true;
        merged.push(h);
      });
      return merged.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    }

    function fetchYear(year) {
      return fetch(API_BASE + year + '.json')
        .then(r => r.ok ? r.json() : null)
        .then(data => data ? normalizeYear(data) : [])
        .catch(() => []);
    }

    function loadFromAPI() {
      const year = new Date().getFullYear();
      Promise.all([fetchYear(year), fetchYear(year + 1)])
        .then(results => {
          const merged = mergeWithFallback(results[0].concat(results[1]));
          if (!merged.length) return;
          currentHolidays = merged;
          writeCache(merged);
          render(merged);
        })
        .catch(() => {
          // 加载失败时继续用兜底数据
        });
    }

    const cached = readCache();
    if (cached && (Date.now() - cached.time) < 86400000) {
      currentHolidays = cached.data;
      render(cached.data);
    } else {
      loadFromAPI();
    }

    window.addEventListener('resize', alignCountdown);
    window.addEventListener('load', alignCountdown);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(alignCountdown);
    }
    // 每分钟更新一次
    setInterval(() => render(currentHolidays), 60000);
  })();

  /* ===== Service Worker 注册（所有页面统一） ===== */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').then((reg) => reg.update()).catch(() => {});
    });
  }

  /* ===== 版权年份自动更新 ===== */
  document.querySelectorAll('.copyright-year').forEach(el => {
    el.textContent = new Date().getFullYear();
  });

  /* ===== 语言切换 ===== */
  (function initLangSwitch() {
    // 每次打开都检测系统语言：非中文一律用英文
    const sysLang = (navigator.language || navigator.userLanguage || 'zh').toLowerCase();
    let currentLang = sysLang.startsWith('zh') ? 'zh' : 'en';

    // 创建切换按钮，放到页脚版权行内，避免出现在版权下方多一条分隔线
    const footer = document.querySelector('footer');
    const footerBottom = footer && footer.querySelector('.footer-bottom');
    let switcher;
    if (footer) {
      const langWrap = document.createElement('div');
      langWrap.className = 'footer-lang';
      langWrap.innerHTML = '<span>Language</span><div class="lang-switch"><button data-lang="zh" class="' + (currentLang === 'zh' ? 'active' : '') + '">中</button><button data-lang="en" class="' + (currentLang === 'en' ? 'active' : '') + '">EN</button></div>';
      (footerBottom || footer).appendChild(langWrap);
      switcher = langWrap.querySelector('.lang-switch');
    } else {
      // 兜底：放body
      switcher = document.createElement('div');
      switcher.className = 'lang-switch';
      switcher.innerHTML = '<button data-lang="zh" class="' + (currentLang === 'zh' ? 'active' : '') + '">中</button><button data-lang="en" class="' + (currentLang === 'en' ? 'active' : '') + '">EN</button>';
      document.body.appendChild(switcher);
    }

    function applyLang(lang) {
      currentLang = lang;
      document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';

      // 更新按钮状态
      document.querySelectorAll('.lang-switch button').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.lang === lang);
      });

      // 替换所有带data-en的元素
      document.querySelectorAll('[data-en]').forEach(el => {
        if (lang === 'en') {
          if (!el.dataset.zh) el.dataset.zh = el.innerHTML;
          el.innerHTML = el.dataset.en;
        } else {
          if (el.dataset.zh) el.innerHTML = el.dataset.zh;
        }
      });

      // 更新页面title
      const titleEl = document.querySelector('title');
      if (titleEl && titleEl.dataset.en) {
        if (!titleEl.dataset.zh) titleEl.dataset.zh = titleEl.textContent;
        document.title = lang === 'en' ? titleEl.dataset.en : titleEl.dataset.zh;
      }
    }

    // 绑定按钮事件
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.lang-switch button');
      if (btn && btn.dataset.lang) {
        applyLang(btn.dataset.lang);
      }
    });

    // 页面加载时应用语言
    if (currentLang === 'en') {
      applyLang('en');
    }
  })();
})();
