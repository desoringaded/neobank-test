import { enterContent } from './motion.js';
import { recordMovement } from './bank.js';

// The share image contains the same public URL as Web Share.
const recipientUrl = 'https://neobank-test.pages.dev/receive.html#GDN-DEMO-001';
const shareImage = 'assets/qr-recipient.png';
const merchant = 'Кофейня';
const amount = 450;
const price = '4,50 $';

export function createQr({ content, title, overlay, complete }) {
  let mode = '';
  let timer;
  let recognized = false;
  let paying = false;
  let cachedImage;

  function close() {
    clearTimeout(timer);
    mode = '';
    recognized = false;
    paying = false;
    overlay.classList.remove('qr-overlay');
    delete overlay.dataset.qrMode;
  }

  function scan() {
    return `<div class="qr-camera-view">
      <img class="qr-camera-photo" src="assets/qr-cafe.webp" alt="" draggable="false">
      <button type="button" class="qr-reticle" data-qr="recognize" aria-label="Распознать QR-код в рамке">
        <i></i><i></i><i></i><i></i><span class="qr-laser"></span>
      </button>
      <div class="qr-camera-footer">
        <div class="qr-camera-guide" role="status">Наведите камеру на QR-код</div>
        <div class="qr-bill" hidden>
          <div class="qr-bill-info"><span>Оплата по QR</span><strong>${merchant}</strong><b>${price}</b></div>
          <button type="button" class="qr-cta" data-qr="pay">Оплатить ${price}</button>
          <small class="qr-feedback" role="status"></small>
        </div>
      </div>
    </div>`;
  }

  function share() {
    return `<div class="qr-share-view">
      <div class="qr-personal">
        <h3>QR для перевода</h3>
        <div class="qr-code-card"><img src="${shareImage}" width="232" height="232" alt="QR-код демонстрационного получателя Garden"></div>
        <strong>Garden · USD</strong><p>Демо-ID GDN-DEMO-001</p>
      </div>
      <div class="qr-share-footer">
        <button type="button" data-qr="share-file" class="qr-cta">Поделиться QR-кодом</button>
        <small class="qr-feedback" role="status"></small>
      </div>
    </div>`;
  }

  function showTab(next, focusTab = false) {
    if (mode === next) return;
    const changingTabs = Boolean(mode);
    clearTimeout(timer);
    mode = next;
    recognized = false;
    const isScan = mode === 'scan';
    overlay.dataset.qrMode = mode;
    content.innerHTML = `<div class="qr-tabs" role="tablist" aria-label="Режим QR">
      <button type="button" id="qr-scan-tab" role="tab" aria-selected="${isScan}" aria-controls="qr-panel" tabindex="${isScan ? 0 : -1}" data-qr-tab="scan">Сканировать</button>
      <button type="button" id="qr-share-tab" role="tab" aria-selected="${!isScan}" aria-controls="qr-panel" tabindex="${isScan ? -1 : 0}" data-qr-tab="share">Поделиться</button>
    </div><div class="qr-panel" role="tabpanel" id="qr-panel" aria-labelledby="qr-${mode}-tab">${isScan ? scan() : share()}</div>`;
    if (changingTabs) enterContent(content.querySelector('.qr-panel'), isScan ? -1 : 1);
    if (focusTab) content.querySelector('[aria-selected=true]').focus({ preventScroll: true });
    if (isScan) timer = setTimeout(recognize, 2300);
  }

  function recognize() {
    if (mode !== 'scan' || recognized) return;
    clearTimeout(timer);
    recognized = true;
    const guide = content.querySelector('.qr-camera-guide');
    const target = content.querySelector('.qr-reticle');
    const wasFocused = document.activeElement === target;
    target.disabled = true;
    target.classList.add('is-detected');
    guide.textContent = 'QR-код распознан';
    content.querySelector('.qr-bill').hidden = false;
    if (wasFocused) content.querySelector('[data-qr="pay"]').focus({ preventScroll: true });
  }

  function open() {
    close();
    title.textContent = 'QR-код';
    overlay.classList.add('qr-overlay');
    showTab('scan');
    // Preload before the tap so native sharing keeps its user activation on iOS.
    if (!cachedImage) {
      fetch(shareImage).then(response => {
        if (!response.ok) throw new Error('Could not load QR image');
        return response.blob();
      }).then(blob => { cachedImage = new File([blob], 'garden-qr.png', { type: 'image/png' }); }).catch(() => {});
    }
  }

  function pay() {
    if (mode !== 'scan' || !recognized || paying) return;
    const feedback = content.querySelector('.qr-feedback');
    paying = true;
    let entry;
    try {
      entry = recordMovement({
        kind: 'payment', from: 'main', to: null, accountId: 'main', amount, name: merchant, detail: 'Оплата по QR'
      });
    } catch (error) {
      paying = false;
      feedback.textContent = error.message;
      return;
    }
    complete(entry);
  }

  async function shareFile() {
    const feedback = content.querySelector('.qr-feedback');
    if (navigator.share) {
      try {
        const data = { title: 'Демо-получатель Garden', url: recipientUrl };
        if (cachedImage && navigator.canShare?.({ files: [cachedImage] })) {
          await navigator.share({ title: data.title, files: [cachedImage] });
        } else {
          await navigator.share(data);
        }
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    const link = document.createElement('a');
    link.href = shareImage;
    link.download = 'garden-qr.png';
    content.append(link);
    link.click();
    link.remove();
    feedback.textContent = 'QR-код можно отправить из загрузок';
  }

  content.addEventListener('click', event => {
    if (!mode) return;
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.qrTab) showTab(button.dataset.qrTab, true);
    if (button.dataset.qr === 'recognize') recognize();
    if (button.dataset.qr === 'pay') pay();
    if (button.dataset.qr === 'share-file') shareFile();
  });
  content.addEventListener('keydown', event => {
    if (!mode || !event.target.closest('[data-qr-tab]')) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'scan' : event.key === 'End' ? 'share' : mode === 'scan' ? 'share' : 'scan';
    showTab(next, true);
  });
  return { open, close };
}
