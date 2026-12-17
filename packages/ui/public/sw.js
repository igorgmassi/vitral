self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
  let dados = { title: 'Vitral 3.0', body: 'Atualização pendente no Centro de Comando.' };
  try {
    if (event.data) {
      const json = event.data.json();
      dados = {
        title: json.title || dados.title,
        body: json.body || dados.body,
      };
    }
  } catch {
  }
  event.waitUntil(
    self.registration.showNotification(dados.title, {
      body: dados.body,
      icon: './icon-vitral.svg',
      badge: './icon-vitral.svg',
    }),
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientes => {
      if (clientes.length > 0 && 'focus' in clientes[0]) {
        return clientes[0].focus();
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./');
      }
      return undefined;
    }),
  );
});
