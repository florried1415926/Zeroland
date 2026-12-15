import Phaser from "phaser";
import { typeIcon, typeName, type MapData, type MapLocation, type ResourceType } from "../../../shared/mapTypes";
import { playWave } from "./sounds";
import { INTERACT_RADIUS, PLAYER_RADIUS, nearestLocation, stepMovement } from "../../../shared/movement";

// The map, the player and movement. The server owns positions and scores: this scene
// moves the player smoothly, sends the position about 15 times a second, and asks the
// server to open a location when the player presses E or clicks it.

const VIEW_W = 850; // map pixels visible across the screen (change these two to zoom in or out)
const VIEW_H = 636;
const SEND_EVERY_MS = 66;
const RESOURCE_TYPES: ResourceType[] = ["food", "water", "shelter", "treasure"];
const FONT = "Inter, system-ui, sans-serif";

export interface OtherPlayer {
  id: string;
  name: string;
  color: number;
  x: number;
  y: number;
  connected: boolean;
}

/** Treasure Rush: one resource on the ground, as the server last reported it. */
export interface PickupView {
  id: string;
  type: ResourceType;
  /** 0 fundamental, 1 medium, 2 hard */
  level: number;
  x: number;
  y: number;
  /** Session id of the player answering it ("" = free) */
  holder: string;
  holderName: string;
  taken: boolean;
  /** This player already gave it up (no second try) */
  tried: boolean;
}

const LEVEL_WORDS = ["Fundamental", "Medium", "Hard"];

interface PickupSprite {
  box: Phaser.GameObjects.Container;
  lock: Phaser.GameObjects.Container;
  lockText: Phaser.GameObjects.Text;
  lockBg: Phaser.GameObjects.Graphics;
  holderName: string;
  gone: boolean;
  /** Second wave: can't be picked up until its parachute lands (scene time, ms) */
  landsAt: number;
}

export interface SceneController {
  /** "classic" or "rush" (Treasure Rush) */
  mode(): string;
  /** Treasure Rush: the resources on the ground */
  pickups(): PickupView[];
  mySessionId(): string;
  sendMove(x: number, y: number): void;
  /** Everyone else in the room, as the server last reported them. */
  otherPlayers(): OtherPlayer[];
  requestOpen(locationId: string): void;
  /** How many of a location's three questions this player has answered. */
  progressAt(locationId: string): number;
  /** Living points reached 0: treasure can't be opened until a living resource is collected. */
  treasureLocked(): boolean;
  /** "playing" | "return" (head back to the gathering area) | "ceremony" */
  phase(): string;
  /** Where the server has this player (used in the ceremony, when the server moves everyone). */
  myServerPos(): { x: number; y: number } | null;
}

export interface WorldSceneOptions {
  map: MapData;
  playerName: string;
  playerColor: number;
  start: { x: number; y: number };
  controller: SceneController;
}

export class WorldScene extends Phaser.Scene {
  private opts: WorldSceneOptions;
  private player!: Phaser.GameObjects.Container;
  private pos = { x: 0, y: 0 };
  private keys!: Record<"up" | "down" | "left" | "right" | "w" | "a" | "s" | "d" | "e", Phaser.Input.Keyboard.Key>;
  private nearId: string | null = null;
  private nearLoc: MapLocation | null = null;
  private nearBanner!: Phaser.GameObjects.Container;
  private nearBannerBg!: Phaser.GameObjects.Graphics;
  private nearBannerText!: Phaser.GameObjects.Text;
  private nearBannerHint!: Phaser.GameObjects.Text;
  private inputOn = true;
  private lastSent = 0;
  private moved = false;
  private debugTarget: { x: number; y: number } | null = null;
  private others = new Map<string, Phaser.GameObjects.Container>();
  private inCeremony = false;
  private returnArrow!: Phaser.GameObjects.Graphics;
  private rush = false;
  private pickupSprites = new Map<string, PickupSprite>();
  private nearPickup: PickupView | null = null;
  private nearPickupKey = "";
  /** False until the first resources are drawn: those (and any after a reconnect) are already on the ground */
  private pickupsDrawn = false;
  private waveSounded = false;

  constructor(opts: WorldSceneOptions) {
    super("world");
    this.opts = opts;
  }

  preload() {
    const { map } = this.opts;
    // Built-in worlds have an SVG picture; teachers' worlds a JPEG/PNG (or none yet).
    if (map.background.endsWith(".svg")) this.load.svg("background", map.background, { width: map.width, height: map.height });
    else if (map.background) this.load.image("background", map.background);
    for (const t of RESOURCE_TYPES) this.load.svg(`icon-${t}`, `/icons/${typeIcon(map, t)}.svg`, { width: 96, height: 96 });
    this.load.svg("parachute", "/icons/parachute.svg", { width: 120, height: 100 });
  }

  create() {
    const { map } = this.opts;
    if (this.textures.exists("background")) {
      this.add.image(0, 0, "background").setOrigin(0, 0).setDisplaySize(map.width, map.height);
    } else {
      // No picture yet: a plain dark ground with a faint grid.
      const g = this.add.graphics();
      g.fillStyle(0x1e1f26, 1).fillRect(0, 0, map.width, map.height);
      g.lineStyle(2, 0xffffff, 0.05);
      for (let x = 0; x <= map.width; x += 120) g.lineBetween(x, 0, x, map.height);
      for (let y = 0; y <= map.height; y += 120) g.lineBetween(0, y, map.width, y);
    }
    if (map.drawGathering) this.drawGathering();

    this.rush = this.opts.controller.mode() === "rush";
    // Treasure Rush has no stations: the resources lie scattered around the map instead.
    if (!this.rush) for (const loc of map.locations) this.drawLocation(loc);
    this.makeNearBanner();

    this.returnArrow = this.add.graphics().setDepth(12).setVisible(false);
    this.returnArrow.fillStyle(0xd4a017, 1);
    this.returnArrow.lineStyle(4, 0xffffff, 1);
    this.returnArrow.beginPath();
    this.returnArrow.moveTo(22, 0);
    this.returnArrow.lineTo(-12, -16);
    this.returnArrow.lineTo(-4, 0);
    this.returnArrow.lineTo(-12, 16);
    this.returnArrow.closePath();
    this.returnArrow.fillPath();
    this.returnArrow.strokePath();

    this.pos = { ...this.opts.start };
    this.player = this.makePlayer(this.opts.playerName, this.opts.playerColor).setDepth(10);
    this.player.setPosition(this.pos.x, this.pos.y);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, map.width, map.height);
    cam.startFollow(this.player, true, 0.15, 0.15);
    this.fitZoom();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.fitZoom());

    // Test hook: with ?debug in the address, scripts can move the player directly.
    if (new URLSearchParams(window.location.search).has("debug")) {
      (window as unknown as { zeroland: unknown }).zeroland = {
        // Walks there at normal speed, as if the arrow keys were held.
        walkTo: (x: number, y: number) => {
          this.debugTarget = { x, y };
        },
        pos: () => ({ ...this.pos }),
        pickups: () => this.opts.controller.pickups(),
        map: this.opts.map,
      };
    }

    const kb = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    // No key capture: the question popup's text box must still receive W, A, S, D and E.
    this.keys = kb.addKeys(
      { up: K.UP, down: K.DOWN, left: K.LEFT, right: K.RIGHT, w: K.W, a: K.A, s: K.S, d: K.D, e: K.E },
      false,
    ) as WorldScene["keys"];
    this.keys.e.on("down", () => {
      if (!this.inputOn) return;
      if (this.rush) {
        if (this.nearPickup) this.opts.controller.requestOpen(this.nearPickup.id);
      } else if (this.nearLoc) this.opts.controller.requestOpen(this.nearLoc.id);
    });
    // Stop the page scrolling with the arrow keys while playing.
    window.addEventListener("keydown", this.blockArrowScroll);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener("keydown", this.blockArrowScroll));
  }

  private blockArrowScroll = (e: KeyboardEvent) => {
    if (this.inputOn && e.key.startsWith("Arrow") && !(e.target instanceof HTMLInputElement)) e.preventDefault();
  };

  update(time: number, deltaMs: number) {
    const phase = this.opts.controller.phase();
    if (phase === "ceremony") {
      this.ceremonyUpdate(deltaMs);
      return;
    }
    this.updateReturnArrow(phase);
    if (this.inputOn) {
      const k = this.keys;
      const dir = {
        x: (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0),
        y: (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0),
      };
      if (this.debugTarget) {
        dir.x = this.debugTarget.x - this.pos.x;
        dir.y = this.debugTarget.y - this.pos.y;
        if (Math.hypot(dir.x, dir.y) < 6) this.debugTarget = null;
      }
      if (dir.x !== 0 || dir.y !== 0) {
        this.pos = stepMovement(this.pos, dir, deltaMs / 1000, this.opts.map);
        this.player.setPosition(this.pos.x, this.pos.y);
        this.moved = true;
      }
    }
    if (this.moved && time - this.lastSent >= SEND_EVERY_MS) {
      this.opts.controller.sendMove(this.pos.x, this.pos.y);
      this.lastSent = time;
      this.moved = false;
    }

    this.syncOthers(deltaMs);

    if (this.rush) {
      this.updatePickups();
      return;
    }
    const near = nearestLocation(this.pos, this.opts.map);
    const nearId = near?.id ?? null;
    if (nearId !== this.nearId) {
      this.nearId = nearId;
      this.showNearBanner(near);
    }
  }

  /** During the return period: an arrow beside the player pointing to the gathering area. */
  private updateReturnArrow(phase: string) {
    const { playground } = this.opts.map;
    const dx = playground.x - this.pos.x;
    const dy = playground.y - this.pos.y;
    const far = Math.hypot(dx, dy) > playground.r;
    if (phase !== "return" || !far) {
      this.returnArrow.setVisible(false);
      return;
    }
    const a = Math.atan2(dy, dx);
    const pulse = 66 + Math.sin(this.time.now / 150) * 6;
    this.returnArrow.setPosition(this.pos.x + Math.cos(a) * pulse, this.pos.y + Math.sin(a) * pulse).setRotation(a).setVisible(true);
  }

  /** The ceremony: the camera holds on the gathering area and everyone walks where the server puts them. */
  private ceremonyUpdate(deltaMs: number) {
    const { playground } = this.opts.map;
    if (!this.inCeremony) {
      this.inCeremony = true;
      this.setInputEnabled(false);
      this.returnArrow.setVisible(false);
      this.nearBanner.setVisible(false);
      this.nearLoc = null;
      this.nearPickup = null;
      // The resources left on the ground disappear for the ceremony.
      for (const sp of this.pickupSprites.values()) {
        sp.box.setVisible(false);
        sp.lock.setVisible(false);
      }
      const cam = this.cameras.main;
      cam.stopFollow();
      cam.centerOn(playground.x, playground.y - 20);
      const { width, height } = this.scale.gameSize;
      cam.setZoom(Math.min(width / 760, height / 640));
      // The teleport: everyone appears around the gathering area at once.
      const mine = this.opts.controller.myServerPos();
      if (mine) this.setPlayerPosition(mine.x, mine.y);
      this.syncOthers(0, true);
    }
    const step = (140 * deltaMs) / 1000; // walking pace for the podium walk-ups
    const mine = this.opts.controller.myServerPos();
    if (mine) {
      const dx = mine.x - this.pos.x;
      const dy = mine.y - this.pos.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.5) {
        const k = Math.min(1, step / d);
        this.setPlayerPosition(this.pos.x + dx * k, this.pos.y + dy * k);
      }
    }
    this.syncOthers(deltaMs, false, step);
  }

  /** Draws everyone else, gliding each one toward the position the server last sent. */
  private syncOthers(deltaMs: number, snap = false, walkStep = 0) {
    const seen = new Set<string>();
    const blend = 1 - Math.exp(-deltaMs / 80);
    for (const o of this.opts.controller.otherPlayers()) {
      seen.add(o.id);
      let sprite = this.others.get(o.id);
      if (!sprite) {
        sprite = this.makePlayer(o.name, o.color).setDepth(9).setPosition(o.x, o.y);
        this.others.set(o.id, sprite);
      }
      sprite.setAlpha(o.connected ? 1 : 0.35); // faded while their connection is down
      const dx = o.x - sprite.x;
      const dy = o.y - sprite.y;
      const d = Math.hypot(dx, dy);
      if (snap || (!walkStep && d > 300)) sprite.setPosition(o.x, o.y); // teleport, or too far to glide: jump
      else if (walkStep) sprite.setPosition(sprite.x + dx * Math.min(1, walkStep / Math.max(d, 0.001)), sprite.y + dy * Math.min(1, walkStep / Math.max(d, 0.001)));
      else sprite.setPosition(sprite.x + dx * blend, sprite.y + dy * blend);
    }
    for (const [id, sprite] of this.others) {
      if (!seen.has(id)) {
        sprite.destroy();
        this.others.delete(id);
      }
    }
  }

  /** Called while a question is open: the player stands still and keys go to the popup. */
  setInputEnabled(on: boolean) {
    this.inputOn = on;
    const kb = this.input.keyboard;
    if (!kb) return;
    kb.resetKeys();
    kb.enabled = on;
  }

  /** The server corrected the player's position. */
  setPlayerPosition(x: number, y: number) {
    this.pos = { x, y };
    this.player?.setPosition(x, y);
  }

  /** Redraws the banner, for example after a question at this location was answered. */
  refreshBanner() {
    if (this.rush) this.nearPickupKey = ""; // redrawn on the next frame
    else if (this.nearLoc) this.showNearBanner(this.nearLoc);
  }

  // ---------------- Treasure Rush ----------------

  /** Draws, locks, fades and drops resources to match the server, and finds the one the player can pick up. */
  private updatePickups() {
    const list = this.opts.controller.pickups();
    const seen = new Set<string>();
    const view = this.cameras.main.worldView;
    const landings: number[] = [];
    let waveArrived = false;
    let best: PickupView | null = null;
    let bestD = INTERACT_RADIUS;
    for (const pk of list) {
      seen.add(pk.id);
      let sp = this.pickupSprites.get(pk.id);
      if (!sp) {
        if (pk.taken) continue; // already gone before this page drew it
        const secondWave = this.pickupsDrawn && pk.id.startsWith("b");
        sp = this.makePickup(pk, !secondWave);
        this.pickupSprites.set(pk.id, sp);
        if (secondWave) {
          waveArrived = true;
          // Only the ones landing on this player's screen float down; the rest are simply there when they walk over.
          const onScreen = pk.x > view.x - 40 && pk.x < view.right + 40 && pk.y > view.y - 40 && pk.y < view.bottom + 60;
          if (onScreen) landings.push(this.parachute(sp, pk, landings.length * 170, pk.y - (view.y - 90)));
        }
      }
      if (pk.taken) {
        if (!sp.gone) {
          sp.gone = true;
          sp.lock.setVisible(false);
          this.tweens.killTweensOf(sp.box);
          this.tweens.add({ targets: sp.box, alpha: 0, scale: 1.5, y: pk.y - 40, duration: 700, ease: "Quad.easeOut", onComplete: () => sp!.box.setVisible(false) });
        }
        continue;
      }
      const held = !!pk.holder && pk.holder !== this.opts.controller.mySessionId();
      if (held && sp.holderName !== pk.holderName) {
        sp.holderName = pk.holderName;
        sp.lockText.setText(pk.holderName);
        const w = Math.max(64, sp.lockText.width + 52);
        sp.lockBg.clear();
        sp.lockBg.fillStyle(0x3c4043, 0.92).fillRoundedRect(-w / 2, -20, w, 40, 20);
        sp.lockText.setX(12);
        (sp.lock.list[1] as Phaser.GameObjects.Text).setX(-w / 2 + 20);
      }
      sp.lock.setVisible(held);
      sp.box.setAlpha(pk.tried ? 0.4 : held ? 0.75 : 1);
      const d = Math.hypot(this.pos.x - pk.x, this.pos.y - pk.y);
      if (d <= bestD && this.time.now >= sp.landsAt) {
        best = pk;
        bestD = d;
      }
    }
    this.pickupsDrawn ||= list.length > 0;
    if (waveArrived && !this.waveSounded) {
      this.waveSounded = true;
      playWave(landings.length ? Math.min(...landings) / 1000 : 2, landings.map((ms) => ms / 1000));
    }
    for (const [id, sp] of this.pickupSprites) {
      if (!seen.has(id)) {
        sp.box.destroy();
        this.pickupSprites.delete(id);
      }
    }
    const key = best ? `${best.id}|${best.holder}|${best.tried}|${this.opts.controller.treasureLocked()}` : "";
    if (key !== this.nearPickupKey) {
      this.nearPickupKey = key;
      this.nearPickup = best;
      this.showPickupBanner(best);
    }
  }

  private makePickup(pk: PickupView, bounceIn = true): PickupSprite {
    const shadow = this.add.ellipse(0, 34, 70, 18, 0x000000, 0.22);
    const glow = this.add.circle(0, 0, 46, pk.type === "treasure" ? 0xfff3b0 : 0xffffff, 0.75).setStrokeStyle(3, pk.type === "treasure" ? 0xd4a017 : 0xffffff, 0.9);
    const icon = this.add.image(0, -2, `icon-${pk.type}`).setScale(0.62);
    // 1, 2 or 3 stars for fundamental, medium, hard
    const n = pk.level + 1;
    const starW = 22;
    const pillW = n * starW + 14;
    const starBg = this.add.graphics();
    starBg.fillStyle(0x1f2a5c, 0.9).fillRoundedRect(-pillW / 2, 40, pillW, 26, 13);
    const stars = this.add
      .text(0, 53, "★".repeat(n), { fontFamily: FONT, fontSize: "20px", color: "#ffd54a" })
      .setOrigin(0.5)
      .setResolution(2);
    const lockBg = this.add.graphics();
    const lockIcon = this.add.text(0, 0, "🔒", { fontFamily: FONT, fontSize: "20px" }).setOrigin(0.5).setResolution(2);
    const lockText = this.add
      .text(12, 0, "", { fontFamily: FONT, fontSize: "18px", fontStyle: "bold", color: "#ffffff" })
      .setOrigin(0.5)
      .setResolution(2);
    // Who is answering it: a tag under the stars, above the players so their name tags don't cover it
    const lock = this.add.container(pk.x, pk.y + 92, [lockBg, lockIcon, lockText]).setDepth(11).setVisible(false);
    const box = this.add.container(pk.x, pk.y, [shadow, glow, icon, starBg, stars]).setDepth(5);
    box.once(Phaser.GameObjects.Events.DESTROY, () => lock.destroy());
    box.setSize(96, 96).setInteractive({ useHandCursor: true });
    box.on("pointerdown", () => {
      if (this.inputOn && this.opts.controller.phase() === "playing") this.opts.controller.requestOpen(pk.id);
    });
    // The first wave: a little bounce as the match starts
    if (bounceIn) {
      box.setScale(0);
      this.tweens.add({ targets: box, scale: 1, duration: 450, ease: "Back.easeOut", delay: Math.random() * 300 });
    }
    return { box, lock, lockText, lockBg, holderName: "", gone: false, landsAt: 0 };
  }

  /** Second wave: the resource floats down from above the screen under a parachute, swaying, and the parachute
   *  drifts away when it lands (approved on the preview board). Returns when it lands, in ms from now. */
  private parachute(sp: PickupSprite, pk: PickupView, delay: number, fall: number): number {
    const d = 1500 + fall * 0.9;
    const box = sp.box;
    const chute = this.add.image(pk.x, pk.y, "parachute").setDepth(6).setOrigin(0.5, 1).setVisible(false);
    const shadow = this.add.ellipse(pk.x, pk.y + 34, 70, 18, 0x000000, 0.25).setDepth(4).setScale(0.2).setAlpha(0);
    box.setVisible(false);
    sp.landsAt = this.time.now + delay + d;
    const place = (f: number) => {
      const sway = Math.sin(f * Math.PI * 2.5);
      const x = pk.x + sway * 22;
      const y = pk.y - fall * (1 - f);
      box.setPosition(x, y).setRotation(sway * -0.17);
      chute.setPosition(x, y - 40).setRotation(sway * -0.17);
      shadow.setScale(0.2 + 0.8 * f).setAlpha(f);
    };
    place(0);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      delay,
      duration: d,
      onStart: () => {
        box.setVisible(true);
        chute.setVisible(true);
      },
      onUpdate: (tw) => place(tw.getValue() ?? 0),
      onComplete: () => {
        if (!box.active) return;
        box.setPosition(pk.x, pk.y).setRotation(0);
        this.tweens.add({ targets: box, scaleX: 1.12, scaleY: 0.88, duration: 120, yoyo: true });
        this.tweens.add({ targets: chute, x: chute.x + 40, y: chute.y - 120, angle: 25, alpha: 0, duration: 900, ease: "Quad.easeOut", onComplete: () => chute.destroy() });
        this.tweens.add({ targets: shadow, alpha: 0, delay: 300, duration: 500, onComplete: () => shadow.destroy() });
      },
    });
    return delay + d;
  }

  private showPickupBanner(pk: PickupView | null) {
    if (!pk) {
      this.nearBanner.setVisible(false);
      return;
    }
    const map = this.opts.map;
    this.nearBannerText.setText(`${typeName(map, pk.type)} · ${LEVEL_WORDS[pk.level]}`);
    const mine = pk.holder === this.opts.controller.mySessionId();
    const locked = pk.type === "treasure" && this.opts.controller.treasureLocked();
    this.nearBannerHint.setText(
      pk.tried
        ? "You already tried this one"
        : pk.holder && !mine
          ? `${pk.holderName} is answering it`
          : locked
            ? "Locked: living points are 0"
            : "Press E · one try",
    );
    const w = Math.max(this.nearBannerText.width, this.nearBannerHint.width) + 36;
    const h = 74;
    const treasure = pk.type === "treasure";
    this.nearBannerBg.clear();
    this.nearBannerBg.fillStyle(0x000000, 0.18);
    this.nearBannerBg.fillRoundedRect(-w / 2 + 2, -h / 2 + 3, w, h, 14);
    this.nearBannerBg.fillStyle(treasure ? 0xfff3b0 : 0xffffff, 1);
    this.nearBannerBg.lineStyle(3, treasure ? 0xd4a017 : 0x2f6fd8, 1);
    this.nearBannerBg.fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    this.nearBannerBg.strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
    // Above the resource, or below it near the top edge of the map
    const y = pk.y - 120 < 50 ? pk.y + 130 : pk.y - 120;
    this.nearBanner.setPosition(pk.x, y);
    this.nearBanner.setVisible(true);
  }

  private fitZoom() {
    const { width, height } = this.scale.gameSize;
    if (this.inCeremony) this.cameras.main.setZoom(Math.min(width / 760, height / 640));
    else this.cameras.main.setZoom(Math.min(width / VIEW_W, height / VIEW_H));
  }

  private drawLocation(loc: MapLocation) {
    const icon = this.add.image(loc.x, loc.y, `icon-${loc.type}`).setScale(0.92);
    icon.setInteractive({ useHandCursor: true });
    icon.on("pointerdown", () => {
      if (this.inputOn) this.opts.controller.requestOpen(loc.id);
    });
    // The label: in the world's chosen direction, or else away from the gathering place, so it never covers the icon.
    const { playground } = this.opts.map;
    const ang = loc.labelAngle !== undefined ? (loc.labelAngle * Math.PI) / 180 : Math.atan2(loc.y - playground.y, loc.x - playground.x);
    const lx = loc.x + Math.cos(ang) * 100;
    const ly = loc.y + Math.sin(ang) * 100;
    const pill = this.add.graphics();
    const label = this.add
      .text(lx, ly, loc.label, { fontFamily: FONT, fontSize: loc.label.length > 10 ? "24px" : "30px", fontStyle: "bold", color: "#2b2b2b" })
      .setOrigin(0.5)
      .setResolution(2);
    const w = Math.max(124, label.width + 36);
    pill.fillStyle(loc.type === "treasure" ? 0xfff3b0 : 0xffffff, 0.95);
    pill.fillRoundedRect(lx - w / 2, ly - 24, w, 48, 24);
    label.setDepth(1);
  }

  /** Teachers' worlds: the gathering place, its name and the podium (built-in pictures already show them). */
  private drawGathering() {
    const { playground: g, podium } = this.opts.map;
    const area = this.add.graphics();
    area.fillStyle(0xffffff, 0.14).fillCircle(g.x, g.y, g.r);
    area.lineStyle(8, 0xf2c94c, 0.9).strokeCircle(g.x, g.y, g.r);
    area.lineStyle(3, 0xffffff, 0.5).strokeCircle(g.x, g.y, g.r - 14);
    const steps: [{ x: number; y: number }, string, number, number][] = [
      [podium.second, "2", 0xc0c6cf, 44],
      [podium.first, "1", 0xf2c94c, 74],
      [podium.third, "3", 0xc8834d, 34],
    ];
    for (const [p, n, color, h] of steps) {
      const top = g.y + 30 - h;
      area.fillStyle(0x000000, 0.25).fillRect(p.x - 31, top + 4, 62, h);
      area.fillStyle(color, 1).fillRect(p.x - 30, top, 60, h);
      this.add.text(p.x, top + h / 2, n, { fontFamily: FONT, fontSize: "26px", fontStyle: "bold", color: "#2b2b2b" }).setOrigin(0.5).setResolution(2);
    }
    const name = this.add
      .text(g.x, g.y + g.r * 0.55, g.name, { fontFamily: FONT, fontSize: "30px", fontStyle: "bold", color: "#1d1d1f" })
      .setOrigin(0.5)
      .setResolution(2)
      .setDepth(1);
    area.fillStyle(0xffffff, 0.92).fillRoundedRect(g.x - name.width / 2 - 20, name.y - 26, name.width + 40, 52, 26);
  }

  /** The "Water at π/3" banner, shown beside a location while the player is close to it.
   *  It sits over the location's radian label, so the label grows into the banner. */
  private makeNearBanner() {
    this.nearBannerBg = this.add.graphics();
    this.nearBannerText = this.add
      .text(0, -12, "", { fontFamily: FONT, fontSize: "26px", fontStyle: "bold", color: "#1d1d1f" })
      .setOrigin(0.5)
      .setResolution(2);
    this.nearBannerHint = this.add
      .text(0, 18, "", { fontFamily: FONT, fontSize: "19px", color: "#3c4043" })
      .setOrigin(0.5)
      .setResolution(2);
    this.nearBanner = this.add
      .container(0, 0, [this.nearBannerBg, this.nearBannerText, this.nearBannerHint])
      .setDepth(20)
      .setVisible(false);
  }

  private showNearBanner(loc: MapLocation | null) {
    this.nearLoc = loc;
    if (!loc) {
      this.nearBanner.setVisible(false);
      return;
    }
    const done = this.opts.controller.progressAt(loc.id);
    this.nearBannerText.setText(`${typeName(this.opts.map, loc.type)} at ${loc.label}`);
    const locked = loc.type === "treasure" && this.opts.controller.treasureLocked() && done < 3;
    this.nearBannerHint.setText(
      done >= 3 ? "All 3 questions done ✓" : locked ? "Locked: living points are 0" : `Press E · question ${done + 1} of 3`,
    );
    const w = Math.max(this.nearBannerText.width, this.nearBannerHint.width) + 36;
    const h = 74;
    const treasure = loc.type === "treasure";
    this.nearBannerBg.clear();
    this.nearBannerBg.fillStyle(0x000000, 0.18);
    this.nearBannerBg.fillRoundedRect(-w / 2 + 2, -h / 2 + 3, w, h, 14);
    this.nearBannerBg.fillStyle(treasure ? 0xfff3b0 : 0xffffff, 1);
    this.nearBannerBg.lineStyle(3, treasure ? 0xd4a017 : 0x2f6fd8, 1);
    this.nearBannerBg.fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    this.nearBannerBg.strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
    const { playground } = this.opts.map;
    const ang = Math.atan2(loc.y - playground.y, loc.x - playground.x);
    this.nearBanner.setPosition(loc.x + Math.cos(ang) * 112, loc.y + Math.sin(ang) * 112);
    this.nearBanner.setVisible(true);
  }

  private makePlayer(name: string, color: number) {
    const shadow = this.add.ellipse(0, PLAYER_RADIUS + 4, PLAYER_RADIUS * 2, 14, 0x000000, 0.2);
    const body = this.add.circle(0, 0, PLAYER_RADIUS + 4, color).setStrokeStyle(5, 0xffffff);
    const eyeL = this.add.circle(-8, -5, 4, 0xffffff);
    const eyeR = this.add.circle(8, -5, 4, 0xffffff);
    const tag = this.add
      .text(0, -PLAYER_RADIUS - 30, name, { fontFamily: FONT, fontSize: "24px", fontStyle: "bold", color: "#ffffff" })
      .setOrigin(0.5)
      .setResolution(2);
    const tagBg = this.add.graphics();
    const w = Math.max(80, tag.width + 28);
    tagBg.fillStyle(0x1f2a5c, 0.85);
    tagBg.fillRoundedRect(-w / 2, -PLAYER_RADIUS - 48, w, 36, 18);
    return this.add.container(0, 0, [shadow, body, eyeL, eyeR, tagBg, tag]);
  }
}
