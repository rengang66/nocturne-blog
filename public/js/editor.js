/* NOCTURNE — 后台编辑器 */
(function () {
  'use strict';

  var form = document.querySelector('[data-editor]');
  if (!form) return;

  var csrfInput = form.querySelector('input[name="_csrf"]');
  var csrf = csrfInput ? csrfInput.value : '';
  var textarea = form.querySelector('.editor-body');
  var previewBox = form.querySelector('[data-preview]');
  var previewBody = form.querySelector('[data-preview-body]');
  var filePicker = document.createElement('input');
  filePicker.type = 'file';
  filePicker.accept = 'image/*';
  filePicker.style.display = 'none';
  document.body.appendChild(filePicker);

  /* ------------------------------------------------------------ 插入语法 */
  function surround(before, after, placeholder) {
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var value = textarea.value;
    var selected = value.slice(start, end) || placeholder || '';

    textarea.value =
      value.slice(0, start) + before + selected + after + value.slice(end);
    textarea.focus();
    var caret = start + before.length + selected.length;
    textarea.setSelectionRange(caret, caret);
  }

  function prefixLines(prefix) {
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var value = textarea.value;
    var lineStart = value.lastIndexOf('\n', start - 1) + 1;
    var block = value.slice(lineStart, end) || '列表项';
    var next = block
      .split('\n')
      .map(function (line) { return prefix + line; })
      .join('\n');
    textarea.value = value.slice(0, lineStart) + next + value.slice(end);
    textarea.focus();
    textarea.setSelectionRange(lineStart, lineStart + next.length);
  }

  function insertText(text) {
    var start = textarea.selectionStart;
    var value = textarea.value;
    textarea.value = value.slice(0, start) + text + value.slice(textarea.selectionEnd);
    var caret = start + text.length;
    textarea.focus();
    textarea.setSelectionRange(caret, caret);
  }

  var actions = {
    h2: function () { surround('\n## ', '\n', '小标题'); },
    h3: function () { surround('\n### ', '\n', '小标题'); },
    bold: function () { surround('**', '**', '加粗文字'); },
    italic: function () { surround('*', '*', '斜体文字'); },
    code: function () { surround('`', '`', 'code'); },
    quote: function () { prefixLines('> '); },
    ul: function () { prefixLines('- '); },
    link: function () { surround('[', '](https://)', '链接文字'); },
  };

  form.querySelectorAll('[data-md]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var fn = actions[btn.getAttribute('data-md')];
      if (fn) fn();
    });
  });

  /* ---------------------------------------------------------------- 上传 */
  function upload(file) {
    var data = new FormData();
    data.append('file', file);
    return fetch('/admin/upload', {
      method: 'POST',
      body: data,
      headers: { 'x-csrf-token': csrf },
      credentials: 'same-origin',
    }).then(function (res) {
      return res.json();
    });
  }

  function pickFile() {
    return new Promise(function (resolve) {
      filePicker.value = '';
      filePicker.onchange = function () {
        resolve(filePicker.files && filePicker.files[0]);
      };
      filePicker.click();
    });
  }

  var insertImageBtn = form.querySelector('[data-upload-image]');
  if (insertImageBtn) {
    insertImageBtn.addEventListener('click', function () {
      pickFile().then(function (file) {
        if (!file) return;
        insertImageBtn.textContent = '上传中…';
        upload(file)
          .then(function (data) {
            if (data.ok) insertText('\n![' + file.name.replace(/\.[^.]+$/, '') + '](' + data.url + ')\n');
            else alert(data.error || '上传失败');
          })
          .catch(function () { alert('上传失败，请重试'); })
          .finally(function () { insertImageBtn.textContent = '图片'; });
      });
    });
  }

  var coverInput = form.querySelector('[data-cover-input]');
  var coverPreview = form.querySelector('[data-cover-preview]');
  var coverBtn = form.querySelector('[data-upload-cover]');

  function renderCover(url) {
    if (!coverPreview) return;
    coverPreview.innerHTML = url
      ? '<img src="' + url + '" alt="封面预览">'
      : '<span class="mono">暂无封面</span>';
  }

  if (coverBtn) {
    coverBtn.addEventListener('click', function () {
      pickFile().then(function (file) {
        if (!file) return;
        coverBtn.textContent = '上传中…';
        upload(file)
          .then(function (data) {
            if (data.ok) {
              coverInput.value = data.url;
              renderCover(data.url);
            } else {
              alert(data.error || '上传失败');
            }
          })
          .catch(function () { alert('上传失败，请重试'); })
          .finally(function () { coverBtn.textContent = '上传封面'; });
      });
    });
  }

  if (coverInput) {
    coverInput.addEventListener('change', function () {
      renderCover(coverInput.value.trim());
    });
  }

  /* ---------------------------------------------------------------- 预览 */
  var toggleBtn = form.querySelector('[data-toggle-preview]');
  var previewing = false;
  var timer = null;

  function refreshPreview() {
    previewBody.innerHTML = '<p class="mono">渲染中…</p>';
    fetch('/admin/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
      credentials: 'same-origin',
      body: JSON.stringify({ content: textarea.value }),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        previewBody.innerHTML = data.html || '<p class="mono">暂无内容</p>';
      })
      .catch(function () {
        previewBody.innerHTML = '<p class="mono">预览失败</p>';
      });
  }

  if (toggleBtn && previewBox) {
    toggleBtn.addEventListener('click', function () {
      previewing = !previewing;
      previewBox.hidden = !previewing;
      textarea.hidden = previewing;
      toggleBtn.textContent = previewing ? '编辑' : '预览';
      if (previewing) refreshPreview();
    });

    textarea.addEventListener('input', function () {
      if (!previewing) return;
      clearTimeout(timer);
      timer = setTimeout(refreshPreview, 500);
    });
  }

  /* ------------------------------------------------------------ 快捷键 */
  textarea.addEventListener('keydown', function (e) {
    if (e.key === 'Tab') {
      e.preventDefault();
      insertText('  ');
    }
  });

  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      form.submit();
    }
  });
})();
