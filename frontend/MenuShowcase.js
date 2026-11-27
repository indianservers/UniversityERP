import { mountMenu } from './common/menu.js';

const menuMount = document.getElementById('menuMount');

await mountMenu(menuMount, {
  role: 'admin',
  logoutHref: 'Login.html',
  activeHref: 'Administration.html',
});
