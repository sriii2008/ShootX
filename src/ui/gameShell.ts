import {
  CombatSnapshot,
  GAME_COPY,
  PeripheralThreatArrow,
  PersistentArenaRecord,
} from '../game/types';

export interface GameShellCallbacks {
  onStart: () => void;
  onEnterXR: () => void;
  onToggleGyro: () => void;
  onShieldChange: (held: boolean) => void;
  onEmp: () => void;
  onPauseToggle: () => void;
  onRestart: () => void;
  onToTitle: () => void;
  onToggleMute: () => void;
  onToggleEnvironmentMode: () => void;
}

const TITLE_SVG = `
<svg viewBox="0 0 360 64" width="320" height="57" aria-hidden="true">
  <polygon points="6,8 28,8 20,56 0,56" fill="#5ed6ff" />
  <polygon points="34,16 44,16 38,46 28,46" fill="#ffb838" />
  <text x="58" y="45" fill="#f3f7ff" font-family="Chakra Petch, sans-serif" font-size="44" font-weight="700" letter-spacing="5">SHOOTX</text>
</svg>`;

const CROSSHAIR_SVG = `
<svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
  <circle cx="20" cy="20" r="13" fill="none" stroke="rgba(94,214,255,0.68)" stroke-width="1.6" stroke-dasharray="6 4" />
  <line x1="20" y1="2" x2="20" y2="10" stroke="#5ed6ff" stroke-width="2" />
  <line x1="20" y1="30" x2="20" y2="38" stroke="#5ed6ff" stroke-width="2" />
  <line x1="2" y1="20" x2="10" y2="20" stroke="#5ed6ff" stroke-width="2" />
  <line x1="30" y1="20" x2="38" y2="20" stroke="#5ed6ff" stroke-width="2" />
  <circle cx="20" cy="20" r="2.2" fill="#ffb838" />
</svg>`;

const ICON_SOUND_ON = `
<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
  <path d="M18.5 5.5a9 9 0 0 1 0 13" />
</svg>`;

const ICON_SOUND_OFF = `
<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
  <line x1="22" y1="9" x2="16" y2="15" />
  <line x1="16" y1="9" x2="22" y2="15" />
</svg>`;

const ICON_PAUSE = `
<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
  <rect x="6" y="5" width="4" height="14" rx="1" />
  <rect x="14" y="5" width="4" height="14" rx="1" />
</svg>`;

export class GameShell {
  private root: HTMLDivElement;
  private callbacks: GameShellCallbacks;

  // Title refs
  private titleVictoriesEl!: HTMLElement;
  private titleBestEl!: HTMLElement;
  private titleStrikesEl!: HTMLElement;
  private titleDodgesEl!: HTMLElement;
  private modeToggleBtn!: HTMLButtonElement;

  // Minimal non-bar playing elements
  private eventFeedEl!: HTMLElement;
  private reticleChargeEl!: HTMLElement;
  private damageVignetteEl!: HTMLElement;
  private threatArrowEls: HTMLElement[] = [];
  private muteBtn!: HTMLButtonElement;
  private gyroBtn!: HTMLButtonElement;
  private enterXrBtn!: HTMLButtonElement;

  // Modal refs
  private modalCard!: HTMLElement;
  private modalTitleEl!: HTMLElement;
  private modalSubtitleEl!: HTMLElement;
  private modalStatsEl!: HTMLElement;
  private modalPrimaryBtn!: HTMLButtonElement;
  private modalRestartBtn!: HTMLButtonElement;
  private modalArenaBtn!: HTMLButtonElement;
  private modalTitleBtn!: HTMLButtonElement;

  private damageFlashTimer = 0;

  constructor(callbacks: GameShellCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'bp-shell';
    this.buildDOM();
    document.body.appendChild(this.root);
    document.body.dataset.state = 'title';
  }

  private buildDOM(): void {
    // 1. Title Screen
    const titleScreen = document.createElement('section');
    titleScreen.className = 'bp-title-screen';
    titleScreen.setAttribute('aria-label', 'SHOOTX Title Screen');

    const titleContent = document.createElement('div');
    titleContent.className = 'bp-title-content';

    const lockup = document.createElement('div');
    lockup.className = 'bp-title-lockup';
    lockup.innerHTML = TITLE_SVG;

    const tagline = document.createElement('p');
    tagline.className = 'bp-tagline';
    tagline.textContent = GAME_COPY.tagline;
    lockup.appendChild(tagline);

    const hook = document.createElement('p');
    hook.className = 'bp-hook';
    hook.textContent = GAME_COPY.hook;

    const featuresList = document.createElement('ul');
    featuresList.className = 'bp-feature-list';
    for (const f of GAME_COPY.features) {
      const li = document.createElement('li');
      li.className = 'bp-feature-item';
      const ft = document.createElement('span');
      ft.className = 'bp-feature-title';
      ft.textContent = f.title;
      const fd = document.createElement('span');
      fd.className = 'bp-feature-desc';
      fd.textContent = f.desc;
      li.append(ft, fd);
      featuresList.appendChild(li);
    }

    const actions = document.createElement('div');
    actions.className = 'bp-title-actions';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'bp-btn-primary';
    startBtn.dataset.start = 'true';
    startBtn.textContent = GAME_COPY.cta;
    startBtn.addEventListener('click', () => {
      startBtn.blur();
      this.callbacks.onStart();
    });

    this.modeToggleBtn = document.createElement('button');
    this.modeToggleBtn.type = 'button';
    this.modeToggleBtn.className = 'bp-btn-secondary';
    this.modeToggleBtn.textContent = 'Arena: Mixed Reality';
    this.modeToggleBtn.addEventListener('click', () => {
      this.modeToggleBtn.blur();
      this.callbacks.onToggleEnvironmentMode();
    });

    actions.append(startBtn, this.modeToggleBtn);

    const recordStrip = document.createElement('div');
    recordStrip.className = 'bp-record-strip bp-tabular';
    recordStrip.innerHTML = `
      <span>VICTORIES <strong data-rec="victories">0</strong></span>
      <span>BEST SCORE <strong data-rec="best">0</strong></span>
      <span>STRIKES <strong data-rec="strikes">0</strong></span>
      <span>DODGES <strong data-rec="dodges">0</strong></span>
    `;
    this.titleVictoriesEl = recordStrip.querySelector('[data-rec="victories"]')!;
    this.titleBestEl = recordStrip.querySelector('[data-rec="best"]')!;
    this.titleStrikesEl = recordStrip.querySelector('[data-rec="strikes"]')!;
    this.titleDodgesEl = recordStrip.querySelector('[data-rec="dodges"]')!;

    titleContent.append(lockup, hook, featuresList, actions, recordStrip);

    const hint = document.createElement('p');
    hint.className = 'bp-control-hint';
    hint.textContent =
      'Click / Pinch Fire · Hold Charge · Right-Click / Q / Left Palm Shield · F / Two-Hand Push EMP · A/D/C Dodge · R Reload · P Pause';

    titleScreen.append(titleContent, hint);

    // 2. Clean Spatial HUD Layer (zero top/bottom HUD bars; reticle + floating event popup + corner pause/mute icons)
    const hud = document.createElement('div');
    hud.className = 'bp-hud';

    this.damageVignetteEl = document.createElement('div');
    this.damageVignetteEl.className = 'bp-damage-vignette';
    this.damageVignetteEl.dataset.active = 'false';

    const cornerTools = document.createElement('div');
    cornerTools.className = 'bp-corner-tools';
    cornerTools.innerHTML = `
      <button type="button" class="bp-icon-btn" data-action="mute" aria-label="Mute audio (M)" tabindex="-1">${ICON_SOUND_ON}</button>
      <button type="button" class="bp-icon-btn" data-action="pause" aria-label="Pause game (P)" tabindex="-1">${ICON_PAUSE}</button>
    `;
    this.muteBtn = cornerTools.querySelector('[data-action="mute"]')!;
    const pauseBtn = cornerTools.querySelector('[data-action="pause"]') as HTMLButtonElement;

    this.muteBtn.addEventListener('click', () => {
      this.muteBtn.blur();
      this.callbacks.onToggleMute();
    });
    pauseBtn.addEventListener('click', () => {
      pauseBtn.blur();
      this.callbacks.onPauseToggle();
    });

    const reticle = document.createElement('div');
    reticle.className = 'bp-reticle';
    reticle.innerHTML = CROSSHAIR_SVG;
    this.reticleChargeEl = document.createElement('div');
    this.reticleChargeEl.className = 'bp-reticle-charge';
    reticle.appendChild(this.reticleChargeEl);

    this.eventFeedEl = document.createElement('div');
    this.eventFeedEl.className = 'bp-event-feed';
    this.eventFeedEl.dataset.visible = 'false';

    const threatContainer = document.createElement('div');
    threatContainer.className = 'bp-threat-arrows';
    for (let i = 0; i < 6; i++) {
      const arrowEl = document.createElement('div');
      arrowEl.className = 'bp-threat-arrow';
      arrowEl.dataset.visible = 'false';
      arrowEl.innerHTML = `<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
        <polygon points="28,16 8,5 13,16 8,27" fill="#ff4757" stroke="#ffb838" stroke-width="1.5" />
      </svg>`;
      threatContainer.appendChild(arrowEl);
      this.threatArrowEls.push(arrowEl);
    }

    const mobileControls = document.createElement('div');
    mobileControls.className = 'bp-mobile-controls';
    this.gyroBtn = document.createElement('button');
    this.gyroBtn.type = 'button';
    this.gyroBtn.className = 'bp-mobile-gyro';
    this.gyroBtn.textContent = 'GYRO: ON';
    this.gyroBtn.setAttribute('aria-label', 'Toggle gyroscope look');
    this.gyroBtn.addEventListener('click', () => {
      this.callbacks.onToggleGyro();
    });

    const shieldBtn = document.createElement('button');
    shieldBtn.type = 'button';
    shieldBtn.className = 'bp-mobile-action bp-mobile-shield';
    shieldBtn.textContent = 'SHIELD';
    shieldBtn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      shieldBtn.setPointerCapture(event.pointerId);
      this.callbacks.onShieldChange(true);
    });
    const releaseShield = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onShieldChange(false);
    };
    shieldBtn.addEventListener('pointerup', releaseShield);
    shieldBtn.addEventListener('pointercancel', releaseShield);
    shieldBtn.addEventListener('lostpointercapture', releaseShield);

    const empBtn = document.createElement('button');
    empBtn.type = 'button';
    empBtn.className = 'bp-mobile-action bp-mobile-emp';
    empBtn.textContent = 'EMP';
    empBtn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onEmp();
    });
    mobileControls.append(this.gyroBtn, shieldBtn, empBtn);

    this.enterXrBtn = document.createElement('button');
    this.enterXrBtn.type = 'button';
    this.enterXrBtn.className = 'bp-enter-xr';
    this.enterXrBtn.textContent = 'ENTER XR';
    this.enterXrBtn.addEventListener('click', () => {
      this.callbacks.onEnterXR();
    });

    hud.append(
      this.damageVignetteEl,
      threatContainer,
      cornerTools,
      reticle,
      this.eventFeedEl,
      mobileControls
    );

    // 3. Pause / Victory / Game Over Modal
    const modalBackdrop = document.createElement('div');
    modalBackdrop.className = 'bp-modal-backdrop';
    modalBackdrop.setAttribute('role', 'dialog');
    modalBackdrop.setAttribute('aria-modal', 'true');

    this.modalCard = document.createElement('div');
    this.modalCard.className = 'bp-modal-card';

    this.modalTitleEl = document.createElement('h2');
    this.modalTitleEl.className = 'bp-modal-title';

    this.modalSubtitleEl = document.createElement('p');
    this.modalSubtitleEl.className = 'bp-modal-subtitle';

    this.modalStatsEl = document.createElement('div');
    this.modalStatsEl.className = 'bp-modal-stats bp-tabular';

    const modalActions = document.createElement('div');
    modalActions.className = 'bp-modal-actions';

    this.modalPrimaryBtn = document.createElement('button');
    this.modalPrimaryBtn.type = 'button';
    this.modalPrimaryBtn.className = 'bp-btn-primary';
    this.modalPrimaryBtn.dataset.start = 'true';
    this.modalPrimaryBtn.addEventListener('click', () => {
      this.modalPrimaryBtn.blur();
      if (document.body.dataset.state === 'paused') {
        this.callbacks.onPauseToggle();
      } else {
        this.callbacks.onStart();
      }
    });

    this.modalRestartBtn = document.createElement('button');
    this.modalRestartBtn.type = 'button';
    this.modalRestartBtn.className = 'bp-btn-secondary';
    this.modalRestartBtn.textContent = 'Restart';
    this.modalRestartBtn.addEventListener('click', () => {
      this.modalRestartBtn.blur();
      this.callbacks.onRestart();
    });

    this.modalArenaBtn = document.createElement('button');
    this.modalArenaBtn.type = 'button';
    this.modalArenaBtn.className = 'bp-btn-secondary';
    this.modalArenaBtn.textContent = 'Arena: Mixed Reality';
    this.modalArenaBtn.addEventListener('click', () => {
      this.modalArenaBtn.blur();
      this.callbacks.onToggleEnvironmentMode();
    });

    this.modalTitleBtn = document.createElement('button');
    this.modalTitleBtn.type = 'button';
    this.modalTitleBtn.className = 'bp-btn-secondary';
    this.modalTitleBtn.textContent = 'Title Screen';
    this.modalTitleBtn.addEventListener('click', () => {
      this.modalTitleBtn.blur();
      this.callbacks.onToTitle();
    });

    modalActions.append(
      this.modalPrimaryBtn,
      this.modalRestartBtn,
      this.modalArenaBtn,
      this.modalTitleBtn
    );

    this.modalCard.append(
      this.modalTitleEl,
      this.modalSubtitleEl,
      this.modalStatsEl,
      modalActions
    );
    modalBackdrop.appendChild(this.modalCard);

    this.root.append(titleScreen, hud, modalBackdrop, this.enterXrBtn);
  }

  setEnvironmentModeLabel(isVR: boolean): void {
    const label = isVR ? 'Arena: VR Cyber' : 'Arena: Mixed Reality';
    this.modeToggleBtn.textContent = label;
    this.modalArenaBtn.textContent = label;
  }

  setMutedState(muted: boolean): void {
    this.muteBtn.innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
    this.muteBtn.setAttribute(
      'aria-label',
      muted ? 'Unmute audio (M)' : 'Mute audio (M)'
    );
  }

  setGyroEnabled(enabled: boolean): void {
    this.gyroBtn.textContent = enabled ? 'GYRO: ON' : 'TOUCH LOOK';
    this.gyroBtn.setAttribute(
      'aria-label',
      enabled ? 'Disable gyroscope look' : 'Enable gyroscope look'
    );
    this.gyroBtn.dataset.enabled = String(enabled);
  }

  setXRSupported(supported: boolean): void {
    this.enterXrBtn.disabled = !supported;
    this.enterXrBtn.textContent = supported ? 'ENTER XR' : 'XR NOT SUPPORTED';
  }

  setXRSessionActive(active: boolean): void {
    this.enterXrBtn.textContent = active ? 'EXIT XR' : 'ENTER XR';
  }

  triggerDamageFlash(): void {
    this.damageFlashTimer = 0.28;
    this.damageVignetteEl.dataset.active = 'true';
  }

  update(snapshot: CombatSnapshot, record: PersistentArenaRecord, dt: number): void {
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
      if (this.damageFlashTimer === 0) {
        this.damageVignetteEl.dataset.active = 'false';
      }
    }

    const domState =
      snapshot.phase === 'victory' ? 'gameover' : snapshot.phase;
    if (document.body.dataset.state !== domState) {
      document.body.dataset.state = domState;
      this.syncModal(snapshot);
    }

    // Title record strip
    this.titleVictoriesEl.textContent = String(record.victories);
    this.titleBestEl.textContent = String(Math.round(record.bestScore));
    this.titleStrikesEl.textContent = String(record.totalStrikes);
    this.titleDodgesEl.textContent = String(record.totalDodges);

    // Charge reticle visual ring
    const charge = Math.max(
      snapshot.leftBlaster.chargeProgress,
      snapshot.rightBlaster.chargeProgress
    );
    this.reticleChargeEl.style.opacity = charge > 0.04 ? '1' : '0';
    this.reticleChargeEl.style.transform = `scale(${0.65 + charge * 0.7})`;
    this.reticleChargeEl.dataset.ready = charge >= 0.45 ? 'true' : 'false';

    this.eventFeedEl.textContent = snapshot.recentEventText;
    this.eventFeedEl.dataset.visible =
      snapshot.recentEventText.length > 0 ? 'true' : 'false';
    this.eventFeedEl.dataset.kind = snapshot.recentEventText.includes('DODGE')
      ? 'dodge'
      : snapshot.recentEventText.includes('DEFLECT')
        ? 'deflect'
        : 'default';
  }

  updatePeripheralThreats(arrows: ReadonlyArray<PeripheralThreatArrow>): void {
    const count = Math.min(arrows.length, this.threatArrowEls.length);
    for (let i = 0; i < this.threatArrowEls.length; i++) {
      const el = this.threatArrowEls[i];
      if (i >= count) {
        el.dataset.visible = 'false';
        continue;
      }
      const arrow = arrows[i];
      const pctX = 50 + arrow.screenXNorm * 43;
      const pctY = 50 - arrow.screenYNorm * 39;
      el.style.left = `${pctX.toFixed(1)}%`;
      el.style.top = `${pctY.toFixed(1)}%`;
      el.style.transform = `rotate(${arrow.angleRad.toFixed(3)}rad) scale(${arrow.urgent ? 1.15 : 0.92})`;
      el.dataset.urgent = arrow.urgent ? 'true' : 'false';
      el.dataset.visible = 'true';
    }
  }

  private syncModal(snapshot: CombatSnapshot): void {
    if (snapshot.phase === 'paused') {
      this.modalCard.dataset.outcome = 'paused';
      this.modalTitleEl.textContent = 'SYSTEM PAUSED';
      this.modalSubtitleEl.textContent =
        'Combat telemetry frozen. Resume to re-enter the crossfire.';
      this.modalPrimaryBtn.textContent = 'Resume';
      this.modalRestartBtn.style.display = '';
      this.modalArenaBtn.style.display = '';
    } else if (snapshot.phase === 'victory') {
      this.modalCard.dataset.outcome = 'victory';
      this.modalTitleEl.textContent = 'ARENA SECURED — VICTORY';
      this.modalSubtitleEl.textContent =
        'All breach waves neutralized. Your space holds the line.';
      this.modalPrimaryBtn.textContent = 'Play Again';
      this.modalRestartBtn.style.display = 'none';
      this.modalArenaBtn.style.display = 'none';
    } else if (snapshot.phase === 'gameover') {
      this.modalCard.dataset.outcome = 'defeat';
      this.modalTitleEl.textContent = 'SHIELDS DEPLETED';
      this.modalSubtitleEl.textContent = `Breach overwhelmed defense on Wave ${snapshot.wave}/${snapshot.maxWaves}.`;
      this.modalPrimaryBtn.textContent = 'Try Again';
      this.modalRestartBtn.style.display = 'none';
      this.modalArenaBtn.style.display = 'none';
    }

    const tiles: Array<[string, string]> = [
      ['SCORE', String(snapshot.score)],
      ['STRIKES', String(snapshot.strikes)],
      ['DODGES', String(snapshot.dodges)],
      ['DEFLECTS', String(snapshot.deflects)],
      ['ACCURACY', `${snapshot.accuracy}%`],
      ['VICTORIES', String(snapshot.victories)],
    ];

    this.modalStatsEl.innerHTML = tiles
      .map(
        ([label, value]) => `
        <div class="bp-modal-stat-tile">
          <span class="bp-kicker">${label}</span>
          <span class="bp-modal-stat-num">${value}</span>
        </div>`
      )
      .join('');
  }

  dispose(): void {
    this.root.remove();
  }
}
