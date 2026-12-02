/* NOCTURNE — 前台交互（无依赖，约 3KB） */
(function () {
  'use strict';

  /* ---------------------------------------------------------- 移动端导航 */
  var toggle = document.querySelector('[data-nav-toggle]');
  var nav = document.querySelector('.nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      nav.classList.toggle('is-open');
    });
  }

  /* ---------------------------------------------------------------- 复制 */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-9999px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        resolve();
      } catch (e) {
        reject(e);
      } finally {
        document.body.removeChild(ta);
      }
    });
  }

  document.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-copy]');
    if (btn) {
      var block = btn.closest('.code-block');
      var code = block ? block.querySelector('code') : null;
      if (!code) return;
      copyText(code.innerText).then(function () {
        var old = btn.textContent;
        btn.textContent = '已复制';
        btn.classList.add('is-done');
        setTimeout(function () {
          btn.textContent = old;
          btn.classList.remove('is-done');
        }, 1600);
      });
    }

    var copyUrl = event.target.closest('[data-copy-url]');
    if (copyUrl) {
      copyText(window.location.href).then(function () {
        var old = copyUrl.textContent;
        copyUrl.textContent = '链接已复制';
        setTimeout(function () { copyUrl.textContent = old; }, 1600);
      });
    }
  });

  /* ------------------------------------------------------------ 阅读进度 */
  var bar = document.querySelector('[data-progress]');
  var article = document.querySelector('[data-article]');
  if (bar && article) {
    var ticking = false;
    var update = function () {
      var rect = article.getBoundingClientRect();
      var total = rect.height - window.innerHeight * 0.55;
      var passed = -rect.top + window.innerHeight * 0.28;
      var ratio = total > 0 ? passed / total : 0;
      bar.style.width = Math.min(100, Math.max(0, ratio * 100)) + '%';
      ticking = false;
    };
    window.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });
    update();
  }

  /* ---------------------------------------------------------------- 目录 */
  var links = Array.prototype.slice.call(document.querySelectorAll('[data-toc-link]'));
  if (links.length) {
    var headings = links
      .map(function (link) {
        var id = decodeURIComponent(link.getAttribute('href').slice(1));
        var el = document.getElementById(id);
        return el ? { el: el, link: link } : null;
      })
      .filter(Boolean);

    var setActive = function () {
      var pos = window.scrollY + 110;
      var current = headings[0];
      headings.forEach(function (item) {
        if (item.el.offsetTop <= pos) current = item;
      });
      links.forEach(function (l) { l.classList.remove('is-active'); });
      if (current) current.link.classList.add('is-active');
    };

    window.addEventListener('scroll', setActive, { passive: true });
    setActive();
  }

  /* ------------------------------------------------------------ 回到顶部 */
  var backTop = document.querySelector('[data-back-top]');
  if (backTop) {
    backTop.addEventListener('click', function (e) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* -------------------------------------------------------- 邮件分享补全 */
  var mail = document.querySelector('[data-share-mail]');
  if (mail) {
    mail.addEventListener('click', function () {
      mail.setAttribute('href', mail.getAttribute('href') + encodeURIComponent(window.location.href));
    });
  }
})();
