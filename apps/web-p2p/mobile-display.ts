type LegacyFullscreenDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};

type LegacyFullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => void;
};

type InstallChoice = { outcome: 'accepted' | 'dismissed' };

interface InstallPrompt extends Event {
  prompt(): Promise<InstallChoice | void>;
  userChoice?: Promise<InstallChoice>;
}

interface MobileDisplayOptions {
  fullscreenButtons: readonly HTMLButtonElement[];
  installButtons: readonly HTMLButtonElement[];
  onFullscreenChange: (active: boolean) => void;
  onStatus: (message: string) => void;
}

export function bindMobileDisplay({
  fullscreenButtons, installButtons, onFullscreenChange, onStatus,
}: MobileDisplayOptions): void {
  const doc: LegacyFullscreenDocument = document;
  const root: LegacyFullscreenElement = document.documentElement;
  const standalone = matchMedia('(display-mode: standalone)');
  const fullscreen = matchMedia('(display-mode: fullscreen)');
  const nav: Navigator & { standalone?: boolean } = navigator;
  const appleMobile = /iPhone|iPad|iPod/i.test(nav.userAgent)
    || (/Macintosh/i.test(nav.userAgent) && nav.maxTouchPoints > 1);
  let installed = false;
  let installPrompt: InstallPrompt | undefined;

  const fullscreenElement = () => doc.fullscreenElement ?? doc.webkitFullscreenElement;
  const standaloneApp = () => nav.standalone === true || standalone.matches
    || (fullscreen.matches && !fullscreenElement());

  function updateControls(): void {
    const launchedAsApp = standaloneApp();
    for (const button of fullscreenButtons) button.hidden = launchedAsApp;
    for (const button of installButtons) button.hidden = installed || launchedAsApp;
    onFullscreenChange(Boolean(fullscreenElement()));
  }

  function installHelp(): string {
    if (appleMobile) {
      return 'No Safari, use Compartilhar, Adicionar à Tela de Início e Abrir como App da Web. Depois abra a Arena pelo ícone.';
    }
    const menuHelp = 'No menu do navegador, escolha Instalar app ou Adicionar à tela inicial. Depois abra a Arena pelo ícone.';
    if (!window.isSecureContext) {
      return menuHelp + ' Se a opção não aparecer, abra a Arena por um endereço HTTPS confiável.';
    }
    return menuHelp;
  }

  async function toggleFullscreen(): Promise<void> {
    onStatus('');
    try {
      if (doc.fullscreenElement) {
        await doc.exitFullscreen();
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        doc.webkitExitFullscreen();
      } else if (doc.fullscreenEnabled !== false && root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: 'hide' });
        if (!fullscreenElement()) onStatus(installHelp());
      } else if (doc.webkitFullscreenEnabled !== false && root.webkitRequestFullscreen) {
        root.webkitRequestFullscreen();
      } else {
        onStatus(installHelp());
      }
    } catch {
      onStatus('O navegador bloqueou a tela cheia. ' + installHelp());
    }
  }

  function showInstalled(): void {
    installed = true;
    installPrompt = undefined;
    updateControls();
    onStatus('Abra a Arena pelo ícone na tela inicial para jogar sem a barra do navegador.');
  }

  async function install(): Promise<void> {
    if (standaloneApp() || installed) return;
    const prompt = installPrompt;
    if (!prompt) {
      onStatus(installHelp());
      return;
    }
    installPrompt = undefined;
    onStatus('');
    try {
      const choice = await prompt.prompt() ?? await prompt.userChoice;
      if (choice?.outcome === 'accepted') showInstalled();
    } catch {
      onStatus(installHelp());
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    const prompt = event as InstallPrompt;
    if (standaloneApp() || typeof prompt.prompt !== 'function') return;
    event.preventDefault();
    installPrompt = prompt;
  });
  window.addEventListener('appinstalled', showInstalled);
  for (const button of fullscreenButtons) button.addEventListener('click', () => void toggleFullscreen());
  for (const button of installButtons) button.addEventListener('click', () => void install());
  doc.addEventListener('fullscreenchange', updateControls);
  doc.addEventListener('webkitfullscreenchange', updateControls);
  standalone.addEventListener?.('change', updateControls);
  fullscreen.addEventListener?.('change', updateControls);
  updateControls();
}
