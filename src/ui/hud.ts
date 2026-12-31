import * as THREE from 'three';
import type { ActiveMission, POIMarker } from '../types';
import { ROAD_COORDS } from '../world/city';

export class HUDManager {
  private mapCanvas = document.getElementById('minimap') as HTMLCanvasElement;
  private mapCtx = this.mapCanvas.getContext('2d')!;
  private toastTimer = 0;

  setPlayingVisible(visible: boolean, driving: boolean): void {
    document.getElementById('topbar')!.hidden = !visible;
    document.getElementById('minimap-wrap')!.hidden = !visible;
    document.getElementById('status-right')!.hidden = !visible;
    document.getElementById('speed-hud')!.hidden = !visible || !driving;
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    document.getElementById('touch-controls')!.hidden = !visible || !isTouch;
  }

  updateTelemetry(params: {
    speed: number;
    gear: number;
    rpm: number;
    cash: number;
    health: number;
    camName: string;
    locationName: string;
    timeOfDay: number;
    lights: boolean;
    turnDir: number;
    siren: boolean;
    damage: number;
    pursuitLevel: number;
    mission: ActiveMission | null;
    prompt: string;
    aiming: boolean;
    dt: number;
  }): void {
    const kmh = Math.round(Math.abs(params.speed) * 3.6);
    document.getElementById('speed-val')!.textContent = String(kmh);
    document.getElementById('gear-val')!.textContent = params.gear < 0 ? 'R' : String(params.gear);
    const rpmPct = Math.max(5, Math.min(100, (params.rpm / 6800) * 100));
    document.getElementById('rpm-fill')!.style.width = `${rpmPct}%`;

    document.getElementById('cash-display')!.textContent = `$${Math.round(params.cash).toLocaleString()}`;
    const hf = document.getElementById('health-fill')!;
    hf.style.width = `${Math.max(0, Math.min(100, params.health))}%`;
    hf.style.background = params.health > 50 ? '#10b981' : params.health > 25 ? '#f59e0b' : '#ef4444';

    document.getElementById('cam-display')!.textContent = params.camName;
    document.getElementById('top-location')!.textContent = params.locationName.toUpperCase();

    const h = Math.floor(((params.timeOfDay % 24) + 24) % 24);
    const m = Math.floor((params.timeOfDay % 1) * 60);
    document.getElementById('clock-display')!.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

    const stars = document.getElementById('pursuit-stars')!;
    stars.hidden = params.pursuitLevel <= 0;
    stars.textContent = '★'.repeat(params.pursuitLevel);

    document.getElementById('ind-lights')!.classList.toggle('on', params.lights);
    document.getElementById('ind-left')!.classList.toggle('on', params.turnDir < 0);
    document.getElementById('ind-right')!.classList.toggle('on', params.turnDir > 0);
    const sirenEl = document.getElementById('ind-siren')!;
    sirenEl.hidden = !params.siren;
    sirenEl.classList.toggle('on', params.siren);
    const dmgEl = document.getElementById('ind-dmg')!;
    dmgEl.hidden = params.damage < 0.15;
    dmgEl.classList.toggle('on', params.damage >= 0.15);

    const mc = document.getElementById('mission-card')!;
    if (params.mission) {
      mc.hidden = false;
      document.getElementById('mission-title')!.textContent = params.mission.title;
      document.getElementById('mission-timer')!.textContent = `${Math.ceil(params.mission.timer)}s`;
      document.getElementById('mission-desc')!.textContent = params.mission.checkpoints
        ? `${params.mission.description} (${(params.mission.checkpointIndex ?? 0) + 1}/${params.mission.checkpoints.length})`
        : params.mission.description;
      document.getElementById('mission-reward')!.textContent = `+$${params.mission.reward.toLocaleString()}`;
    } else {
      mc.hidden = true;
    }

    const promptEl = document.getElementById('prompt')!;
    if (params.prompt) {
      promptEl.hidden = false;
      promptEl.textContent = params.prompt;
    } else {
      promptEl.hidden = true;
    }

    document.getElementById('crosshair')!.hidden = !params.aiming;

    if (this.toastTimer > 0) {
      this.toastTimer -= params.dt;
      if (this.toastTimer <= 0) document.getElementById('toast')!.hidden = true;
    }
  }

  toast(msg: string, duration = 3.2): void {
    const el = document.getElementById('toast')!;
    el.textContent = msg;
    el.hidden = false;
    this.toastTimer = duration;
  }

  drawMinimap(
    playerPos: THREE.Vector3,
    heading: number,
    pois: POIMarker[],
    policePos: THREE.Vector3[],
    mission: ActiveMission | null,
    inInterior: boolean,
  ): void {
    const ctx = this.mapCtx;
    const size = this.mapCanvas.width;
    const half = size / 2;
    const scale = 0.62;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = inInterior ? '#171c26' : '#0f1624';
    ctx.fillRect(0, 0, size, size);

    if (!inInterior) {
      ctx.translate(half, half);
      ctx.rotate(heading);

      // Ocean
      ctx.fillStyle = '#0c3b5e';
      ctx.fillRect(-320, (226 - playerPos.z) * scale, 640, 200);
      // Beach
      ctx.fillStyle = '#78684b';
      ctx.fillRect(-320, (198 - playerPos.z) * scale, 640, 28 * scale);
      // Park
      ctx.fillStyle = '#1b4b2a';
      ctx.fillRect((-111 - playerPos.x) * scale, (-111 - playerPos.z) * scale, 42 * scale, 42 * scale);

      // Roads
      ctx.strokeStyle = '#3c485c';
      ctx.lineWidth = 6.5;
      for (const r of ROAD_COORDS) {
        const rx = (r - playerPos.x) * scale;
        const rz = (r - playerPos.z) * scale;
        ctx.beginPath();
        ctx.moveTo(rx, -240);
        ctx.lineTo(rx, 240);
        ctx.moveTo(-240, rz);
        ctx.lineTo(240, rz);
        ctx.stroke();
      }

      // POIs
      for (const p of pois) {
        const px = (p.x - playerPos.x) * scale;
        const pz = (p.z - playerPos.z) * scale;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, pz, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Police dots
      ctx.fillStyle = '#3b82f6';
      for (const pp of policePos) {
        ctx.beginPath();
        ctx.arc((pp.x - playerPos.x) * scale, (pp.z - playerPos.z) * scale, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Mission marker
      if (mission) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc((mission.target.x - playerPos.x) * scale, (mission.target.z - playerPos.z) * scale, 6.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.restore();
      ctx.fillStyle = '#9aa8be';
      ctx.font = 'bold 11px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('INTERIOR', half, half + 4);
    }

    // Center player chevron
    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = '#ff365f';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
