import('./demo.js').catch(err => {
    const status = document.getElementById('status');
    status.className = 'error';
    status.textContent = `Error de carga: ${err.message}. Revisá F12.`;
    console.error(err);
});
