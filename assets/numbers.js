// Helix in numbers: monthly installs and in-app updates, estimated from GitHub's public download counters.
// What each file on GitHub counts as. A separate "-update.exe" would tell Windows updates from
// installs, as .app.tar.gz does on macOS; without one, both download "-setup.exe".
const FILES = {
    macInstalls: /\.dmg$/, windowsInstalls: /-setup\.exe$|-portable\.zip$/,
    macUpdates: /\.app\.tar\.gz$/, windowsUpdates: /-update\.exe$/,
};

const num = (n) => Math.round(n).toLocaleString('en-US');
const monthKey = (t) => new Date(t).toISOString().slice(0, 7);
const monthName = (key, long) => new Date(key + '-15').toLocaleDateString('en-US', long ? { month: 'long', year: 'numeric' } : { month: 'short' });

// One series, one color, monthly bars with a hover tooltip.
function barChart(el, data, tip, label = (d) => monthName(d.month)) {
    const W = 420, H = 170, L = 30, B = 22, T = 6;
    const values = data.map((d) => d.y ?? 0);
    const max = Math.max(1, ...values);
    const step = Math.pow(10, Math.floor(Math.log10(max)));
    const tick = [1, 2, 5, 10].map((m) => m * step).find((t) => max / t <= 4);
    const top = Math.ceil(max / tick) * tick;
    const y = (v) => T + (H - T - B) * (1 - v / top);
    const slot = (W - L) / data.length, bw = Math.min(40, slot * 0.6);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    for (let v = 0; v <= top; v += tick) {
        svg += `<line class="gridline" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`;
    }
    data.forEach((d, i) => {
        const cx = L + slot * (i + 0.5), x0 = cx - bw / 2, t0 = y(d.y ?? 0), h = y(0) - t0, r = Math.min(4, h);
        svg += h > 0 ? `<path class="bar" d="M${x0},${y(0)} V${t0 + r} Q${x0},${t0} ${x0 + r},${t0} H${x0 + bw - r} Q${x0 + bw},${t0} ${x0 + bw},${t0 + r} V${y(0)} Z"/>` : '<path class="bar"/>';
        svg += `<rect class="hit" data-i="${i}" x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}"/>`;
        svg += `<text class="axis" x="${cx}" y="${H - 5}" text-anchor="middle">${label(d)}</text>`;
    });
    el.innerHTML = svg + '</svg><div class="tip"></div>';
    const tipEl = el.querySelector('.tip'), svgEl = el.querySelector('svg');
    el.querySelectorAll('.hit').forEach((hit) => {
        hit.addEventListener('mouseenter', () => {
            const i = +hit.dataset.i, scale = svgEl.clientWidth / W;
            tipEl.innerHTML = tip(data[i]);
            tipEl.style.left = L * scale + slot * (i + 0.5) * scale + 'px';
            tipEl.style.top = y(data[i].y ?? 0) * scale + 'px';
            tipEl.style.display = 'block';
            hit.previousElementSibling.classList.add('on');
        });
        hit.addEventListener('mouseleave', () => { tipEl.style.display = 'none'; hit.previousElementSibling.classList.remove('on'); });
    });
}

async function main() {
    const response = await fetch('https://api.github.com/repos/mickaphd/Helix/releases?per_page=100');
    if (!response.ok) throw new Error(`GitHub isn’t answering (${response.status}). Try again in a moment.`);
    const now = Date.now();
    const releases = (await response.json())
        .filter((r) => !r.draft && !r.prerelease)
        .map((r) => {
            const count = (files) => r.assets.filter((a) => files.test(a.name)).reduce((s, a) => s + a.download_count, 0);
            const counts = Object.fromEntries(Object.entries(FILES).map(([key, files]) => [key, count(files)]));
            return {
                start: Date.parse(r.published_at), ...counts,
                installs: counts.macInstalls + counts.windowsInstalls, updates: counts.macUpdates + counts.windowsUpdates,
            };
        })
        .sort((a, b) => a.start - b.start);
    releases.forEach((r, i) => { r.end = releases[i + 1]?.start ?? now; });

    // Spread each release's counts evenly over the days it was the latest, then add them up by month.
    const months = {};
    for (let t = Date.UTC(new Date(releases[0].start).getUTCFullYear(), new Date(releases[0].start).getUTCMonth()); t <= now; ) {
        const d = new Date(t); months[monthKey(t)] = { installs: 0, updates: 0 };
        t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1);
    }
    for (const r of releases) {
        const span = Math.max(r.end - r.start, 1);
        for (let a = r.start; a < r.end; ) {
            const d = new Date(a), next = Math.min(r.end, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1));
            const share = (next - a) / span, m = months[monthKey(a)];
            m.installs += r.installs * share;
            m.updates += r.updates * share;
            a = next;
        }
    }

    const list = Object.entries(months).map(([month, m]) => ({ month, ...m }));
    const current = list.at(-1);
    const sum = (key) => releases.reduce((s, r) => s + r[key], 0);

    const bySystem = (kind) => `${num(sum('mac' + kind))} on macOS · ${num(sum('windows' + kind))} on Windows`;

    document.getElementById('updated').textContent = new Date(now).toLocaleString('en-US', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    document.getElementById('installs').textContent = num(sum('installs'));
    document.getElementById('updates').textContent = num(sum('updates'));
    document.getElementById('updates-note').textContent = `since November · ${num(current.updates)} this month\n${bySystem('Updates')}`;
    document.getElementById('installs-note').textContent = `since ${new Date(releases[0].start).toLocaleDateString('en-US', { month: 'long' })} · ${num(current.installs)} this month\n${bySystem('Installs')}`;

    barChart(document.getElementById('installs-chart'), list.map((m) => ({ month: m.month, y: m.installs })),
        (d) => `${monthName(d.month, true)} · <b>${num(d.y)}</b> installs${d.month === current.month ? ' so far' : ''}`);
    barChart(document.getElementById('updates-chart'), list.map((m) => ({ month: m.month, y: m.updates })),
        (d) => `${monthName(d.month, true)} · <b>${num(d.y)}</b> updates${d.month === current.month ? ' so far' : ''}`);
}

main().catch((e) => {
    const el = document.getElementById('error');
    el.textContent = e.message;
    el.hidden = false;
});
