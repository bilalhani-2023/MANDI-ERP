document.addEventListener('htmx:responseError', (event) => {
	showError(event.detail.xhr.responseText);
});

function showError(text, errorRedirect) {
	const dlg = document.getElementById('error-dialog');
	const msg = document.getElementById('error-message');
	msg.textContent = text;
    const stockError = text.startsWith('المخزون غير كافٍ');
    msg.style.color = stockError ? '#b91c1c' : '';
    msg.style.whiteSpace = 'pre-wrap';
    msg.style.overflowWrap = 'anywhere';
    msg.style.direction = stockError ? 'rtl' : '';
    if (!dlg.querySelector('.mandi-close')) {
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'btn mandi-close';
        close.textContent = 'رجوع';
        close.onclick = () => dlg.close();
        dlg.appendChild(close);
    }
	dlg.showModal();

	if (errorRedirect) {
		dlg.addEventListener('close', () => {
			window.location.href = errorRedirect;
		}, { once: true });
	}
};