      (function () {
        function pick(assets, patterns) {
          for (var i = 0; i < patterns.length; i++) {
            for (var j = 0; j < assets.length; j++) {
              if (patterns[i].test(assets[j].name)) return assets[j];
            }
          }
          return null;
        }
        function wire(id, asset) {
          if (!asset) return;
          var el = document.getElementById(id);
          if (el) el.href = asset.browser_download_url;
        }
        fetch('https://api.github.com/repos/ftuyama/git-light/releases/latest')
          .then(function (res) {
            if (!res.ok) throw new Error('release lookup failed');
            return res.json();
          })
          .then(function (release) {
            var assets = release.assets || [];
            wire('dl-mac', pick(assets, [/\.dmg$/i, /\.tar\.gz$/i]));
            wire('dl-win', pick(assets, [/-setup\.exe$/i, /\.exe$/i, /\.msi$/i]));
            wire('dl-linux', pick(assets, [/\.AppImage$/i, /\.deb$/i, /\.rpm$/i]));
          })
          .catch(function () {
            /* Fallback hrefs (releases/latest) remain in place. */
          });

        /* Copy quick-install command */
        var copyBtn = document.getElementById('quick-install-copy');
        if (copyBtn) {
          var copyLabel = document.getElementById('quick-install-copy-label');
          var copyText = copyBtn.getAttribute('data-copy-label') || '';
          var copiedText = copyBtn.getAttribute('data-copied-label') || copyText;
          copyBtn.addEventListener('click', function () {
            var cmd = document.getElementById('quick-install-cmd');
            if (!cmd) return;
            var done = function () {
              if (!copyLabel) return;
              copyLabel.textContent = copiedText;
              setTimeout(function () { copyLabel.textContent = copyText; }, 2000);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(cmd.textContent.trim()).then(done, function () {});
            } else {
              var ta = document.createElement('textarea');
              ta.value = cmd.textContent.trim();
              document.body.appendChild(ta);
              ta.select();
              document.execCommand('copy');
              document.body.removeChild(ta);
              done();
            }
          });
        }

        /* Language switcher */
        var langSwitch = document.getElementById('lang-switch');
        if (langSwitch) {
          langSwitch.addEventListener('change', function () {
            /* Prefix keeps the target relative to this page, so a tampered value
               can never turn into an absolute or script URL. */
            if (langSwitch.value) window.location.href = encodeURI('./' + langSwitch.value);
          });
        }

        /* Language hint (default-locale page only) */
        var hint = document.getElementById('lang-hint');
        var siteI18n = window.SITE_I18N;
        if (hint && siteI18n && siteI18n.locales) {
          var DEFAULT_LANG = siteI18n.defaultLocale;
          function normalizeTag(raw) {
            var tag = String(raw || '').toLowerCase().replace(/_/g, '-');
            if (tag === 'en' || tag.indexOf('en-') === 0) return 'en';
            if (tag === 'pt' || tag.indexOf('pt-') === 0) return 'pt-BR';
            if (tag === 'zh' || tag === 'zh-cn' || tag === 'zh-hans' || tag === 'zh-sg') return 'zh-CN';
            if (tag === 'es' || tag.indexOf('es-') === 0) return 'es';
            if (tag === 'fr' || tag.indexOf('fr-') === 0) return 'fr';
            if (tag === 'de' || tag.indexOf('de-') === 0) return 'de';
            if (tag === 'ja' || tag.indexOf('ja-') === 0) return 'ja';
            if (tag === 'it' || tag.indexOf('it-') === 0) return 'it';
            if (tag === 'ko' || tag.indexOf('ko-') === 0) return 'ko';
            return null;
          }
          var candidates = (navigator.languages || []).concat(navigator.language || []);
          var match = null;
          for (var i = 0; i < candidates.length; i++) {
            var resolved = normalizeTag(candidates[i]);
            if (resolved) { match = resolved; break; }
          }
          var dismissed = false;
          try { dismissed = localStorage.getItem('git-light-lang-hint') === 'dismissed'; } catch (e) {}
          var entry = match && match !== DEFAULT_LANG ? siteI18n.locales[match] : null;
          if (entry && !dismissed) {
            var hintText = document.getElementById('lang-hint-text');
            var hintLink = document.getElementById('lang-hint-link');
            if (hintText) hintText.textContent = entry.hint.replace('{language}', entry.label);
            if (hintLink) {
              hintLink.href = entry.href;
              hintLink.textContent = entry.view.replace('{language}', entry.label);
              hintLink.lang = entry.htmlLang;
            }
            hint.hidden = false;
          }
          var hintClose = document.getElementById('lang-hint-close');
          if (hintClose) {
            hintClose.addEventListener('click', function () {
              hint.hidden = true;
              try { localStorage.setItem('git-light-lang-hint', 'dismissed'); } catch (e) {}
            });
          }
        }

        /* Section rail */
        var rail = document.getElementById('section-rail');
        if (rail) {
          var railLinks = Array.prototype.slice.call(rail.querySelectorAll('a[data-section]'));
          var railSections = railLinks
            .map(function (link) { return document.getElementById(link.getAttribute('data-section')); })
            .filter(Boolean);
          var setActiveSection = function (id) {
            railLinks.forEach(function (link) {
              var active = link.getAttribute('data-section') === id;
              link.classList.toggle('active', active);
              if (active) link.setAttribute('aria-current', 'true');
              else link.removeAttribute('aria-current');
            });
            rail.classList.toggle('is-hidden', id === 'home');
          };
          setActiveSection('home');
          if ('IntersectionObserver' in window) {
            var railObserver = new IntersectionObserver(
              function (entries) {
                entries.forEach(function (entry) {
                  if (entry.isIntersecting) setActiveSection(entry.target.id);
                });
              },
              { rootMargin: '-30% 0px -65% 0px' }
            );
            railSections.forEach(function (section) { railObserver.observe(section); });
          }
        }

        /* Screenshot lightbox */
        var lightbox = document.getElementById('lightbox');
        var lightboxImage = document.getElementById('lightbox-image');
        var lightboxCaption = document.getElementById('lightbox-caption');
        var lightboxClose = document.getElementById('lightbox-close');
        if (lightbox && lightboxImage && lightboxCaption && lightboxClose) {
          var lastTrigger = null;
          var hideTimer = null;

          var hideLightbox = function () {
            lightbox.classList.remove('is-open');
            document.body.classList.remove('lightbox-open');
            lightbox.hidden = true;
            if (lastTrigger && typeof lastTrigger.focus === 'function') lastTrigger.focus();
            lastTrigger = null;
          };

          var closeLightbox = function () {
            if (lightbox.hidden) return;
            if ('transition' in lightbox.style) {
              hideTimer = setTimeout(hideLightbox, 180);
            } else {
              hideLightbox();
            }
          };

          var expandTrigger = document.querySelectorAll(
            '.gallery-trigger[data-lightbox], .screenshot-trigger[data-lightbox]'
          );
          expandTrigger.forEach(function (trigger) {
            trigger.addEventListener('click', function (event) {
              event.preventDefault();
              if (hideTimer) {
                clearTimeout(hideTimer);
                hideTimer = null;
              }

              var card = trigger.closest('.gallery-item, .screenshot-frame');
              var image = card ? card.querySelector('img') : null;
              var source = trigger.getAttribute('href') || (image && image.src) || '';

              lastTrigger = trigger;
              lightboxImage.src = source;
              lightboxImage.alt = image ? image.alt : '';
              lightboxCaption.textContent = lightboxImage.alt;
              lightbox.hidden = false;
              document.body.classList.add('lightbox-open');
              requestAnimationFrame(function () {
                lightbox.classList.add('is-open');
              });
              lightboxClose.focus();
            });
          });

          lightboxClose.addEventListener('click', closeLightbox);

          lightbox.addEventListener('click', function (event) {
            if (event.target === lightbox) closeLightbox();
          });

          lightbox.addEventListener('keydown', function (event) {
            if (event.key !== 'Tab') return;
            var focusable = lightbox.querySelectorAll(
              'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
            );
            if (!focusable.length) {
              event.preventDefault();
              return;
            }
            var first = focusable[0];
            var last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          });

          document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && !lightbox.hidden) {
              event.preventDefault();
              closeLightbox();
            }
          });
        }

        /* Scroll reveal */
        var revealEls = document.querySelectorAll(
          '.compare-scroll, .faq-item, .screenshot-frame, .gallery-item, .download-panel, .stack-carousel, .install-box'
        );
        if ('IntersectionObserver' in window) {
          var observer = new IntersectionObserver(
            function (entries) {
              entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                  entry.target.classList.add('visible');
                  observer.unobserve(entry.target);
                }
              });
            },
            { threshold: 0.1 }
          );
          revealEls.forEach(function (el) {
            el.classList.add('reveal');
            observer.observe(el);
          });
        }
      })();
