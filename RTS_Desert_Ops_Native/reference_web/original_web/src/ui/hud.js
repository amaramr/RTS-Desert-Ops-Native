/**
 * وحدة واجهة اللعب (HUD) في game.html:
 * - شريط صحة المبنى، أزرار المعركة، الانتقال لصفحة الإعدادات أو الرئيسية، ولوحة التشخيص
 */
window.HUDController = class HUDController {
    constructor(callbacks) {
        this.cb = callbacks;

        this.elHealthText = document.getElementById('building-status-text');
        this.elHealthBar = document.getElementById('building-health-bar');
        this.elFpsBadge = document.getElementById('fps-badge');
        this.elDebugPanel = document.getElementById('debug-panel');
        this.elStreamBadge = document.getElementById('hd-stream-badge');
        this.streamHideTimer = null;
        this.texTierLabel = 'منخفضة (فورية)';

        this.bindUI();
    }

    bindUI() {
        document.getElementById('btn-fire').addEventListener('click', () => this.cb.onFireBuilding());
        document.getElementById('btn-focus-tank').addEventListener('click', () => this.cb.onFocusTank());
        document.getElementById('btn-reset').addEventListener('click', () => this.cb.onReset());
        document.getElementById('btn-fullscreen').addEventListener('click', () => this.cb.onFullscreen());
        document.getElementById('btn-go-settings').addEventListener('click', () => this.cb.onOpenSettings());
        document.getElementById('btn-go-home').addEventListener('click', () => this.cb.onGoHome());

        document.getElementById('btn-debug').addEventListener('click', () => {
            this.elDebugPanel.classList.toggle('hidden');
        });
        if (this.elFpsBadge) {
            this.elFpsBadge.style.cursor = 'pointer';
            this.elFpsBadge.addEventListener('click', () => {
                this.elDebugPanel.classList.toggle('hidden');
            });
        }
        document.getElementById('btn-close-debug').addEventListener('click', () => {
            this.elDebugPanel.classList.add('hidden');
        });
    }

    updateBuildingHealth(health, state) {
        const labels = ['سليم', 'متضرر', 'مدمر'];
        this.elHealthText.textContent = `المبنى العسكري: ${Math.round(health)}% — ${labels[state]}`;
        this.elHealthBar.style.width = `${health}%`;
        if (health > 50) {
            this.elHealthBar.style.background = 'linear-gradient(90deg, var(--color-success-dark), var(--color-success))';
        } else if (health > 0) {
            this.elHealthBar.style.background = 'linear-gradient(90deg, var(--color-warning-dark), var(--color-warning))';
        } else {
            this.elHealthBar.style.background = 'var(--color-danger-dark)';
        }
    }

    updateStats(fps, frameMs, renderInfo, dpr, poolStats, tank) {
        this.elFpsBadge.textContent = `FPS: ${fps}`;
        this.elFpsBadge.style.color = fps >= 45
            ? 'var(--color-success)'
            : (fps >= 25 ? 'var(--color-warning)' : 'var(--color-danger)');

        if (!this.elDebugPanel.classList.contains('hidden')) {
            document.getElementById('dbg-fps').textContent = `${fps} / 60`;
            document.getElementById('dbg-frame').textContent = `${frameMs.toFixed(1)} ms`;
            document.getElementById('dbg-calls').textContent = renderInfo.render.calls;
            document.getElementById('dbg-tris').textContent = renderInfo.render.triangles;
            document.getElementById('dbg-dpr').textContent = dpr.toFixed(2);
            document.getElementById('dbg-pool').textContent = poolStats;
            document.getElementById('dbg-pos').textContent = `${tank.x.toFixed(1)}, ${tank.z.toFixed(1)}`;
            document.getElementById('dbg-speed').textContent = `${tank.speed.toFixed(1)} م/ث | نطاق ${tank.fireRange}م`;
            const elTex = document.getElementById('dbg-tex');
            if (elTex) elTex.textContent = this.texTierLabel;
            document.getElementById('dbg-state').textContent = tank.moveState;
        }
    }

    updateTextureStreamStatus(st) {
        if (!this.elStreamBadge) return;
        clearTimeout(this.streamHideTimer);
        this.elStreamBadge.textContent = st.label;
        this.elStreamBadge.classList.remove('hidden');
        this.elStreamBadge.classList.toggle('done', !!st.done);
        this.texTierLabel = st.done ? 'عالية (WebP + Normal)' : `ترقية ${st.completed}/${st.total}`;
        if (st.done) {
            this.streamHideTimer = setTimeout(() => {
                this.elStreamBadge.classList.add('hidden');
            }, 2200);
        }
    }
};