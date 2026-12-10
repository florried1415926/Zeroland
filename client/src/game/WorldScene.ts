import Phaser from "phaser";
import type { MapData, MapLocation, ResourceType } from "../../../shared/mapTypes";
import { PLAYER_RADIUS, nearestLocation, randomSpawn, stepMovement } from "../../../shared/movement";

// Milestone 2: one player walking around a theme's map.
// The camera follows the player and shows about an eighth of the map.

const VIEW_W = 850; // map pixels visible across the screen (change these two to zoom in or out)
const VIEW_H = 636;
const RESOURCE_TYPES: ResourceType[] = ["food", "water", "shelter", "treasure"];
const RESOURCE_NAMES: Record<ResourceType, string> = { food: "Food", water: "Water", shelter: "Shelter", treasure: "Treasure" };
const FONT = "Inter, system-ui, sans-serif";

export interface WorldSceneOptions {
  map: MapData;
  playerName: string;
  onNearLocation?: (location: MapLocation | null) => void;
}

export class WorldScene extends Phaser.Scene {
  private opts: WorldSceneOptions;
  private player!: Phaser.GameObjects.Container;
  private pos = { x: 0, y: 0 };
  private keys!: Record<"up" | "down" | "left" | "right" | "w" | "a" | "s" | "d", Phaser.Input.Keyboard.Key>;
  private nearId: string | null = null;
  private nearBanner!: Phaser.GameObjects.Container;
  private nearBannerBg!: Phaser.GameObjects.Graphics;
  private nearBannerText!: Phaser.GameObjects.Text;
  private nearLoc: MapLocation | null = null;

  constructor(opts: WorldSceneOptions) {
    super("world");
    this.opts = opts;
  }

  preload() {
    const { map } = this.opts;
    this.load.svg("background", map.background, { width: map.width, height: map.height });
    for (const t of RESOURCE_TYPES) this.load.svg(`icon-${t}`, `/icons/${t}.svg`, { width: 96, height: 96 });
  }

  create() {
    const { map } = this.opts;
    this.add.image(0, 0, "background").setOrigin(0, 0);

    for (const loc of map.locations) this.drawLocation(loc);
    this.makeNearBanner();

    this.pos = randomSpawn(map);
    this.player = this.makePlayer(this.opts.playerName, 0x5b6cff);
    this.player.setPosition(this.pos.x, this.pos.y);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, map.width, map.height);
    cam.startFollow(this.player, true, 0.15, 0.15);
    this.fitZoom();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.fitZoom());

    // Test hook: with ?debug in the address, scripts can move the player directly.
    if (new URLSearchParams(window.location.search).has("debug")) {
      (window as unknown as { zeroland: unknown }).zeroland = {
        teleport: (x: number, y: number) => {
          this.pos = { x, y };
          this.player.setPosition(x, y);
        },
        map: this.opts.map,
      };
    }

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.UP,
      down: Phaser.Input.Keyboard.KeyCodes.DOWN,
      left: Phaser.Input.Keyboard.KeyCodes.LEFT,
      right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      w: Phaser.Input.Keyboard.KeyCodes.W,
      a: Phaser.Input.Keyboard.KeyCodes.A,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      d: Phaser.Input.Keyboard.KeyCodes.D,
    }) as WorldScene["keys"];
  }

  update(_time: number, deltaMs: number) {
    const k = this.keys;
    const dir = {
      x: (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0),
      y: (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0),
    };
    if (dir.x !== 0 || dir.y !== 0) {
      this.pos = stepMovement(this.pos, dir, deltaMs / 1000, this.opts.map);
      this.player.setPosition(this.pos.x, this.pos.y);
    }

    const near = nearestLocation(this.pos, this.opts.map);
    const nearId = near?.id ?? null;
    if (nearId !== this.nearId) {
      this.nearId = nearId;
      this.showNearBanner(near);
      this.opts.onNearLocation?.(near);
    }
  }

  private fitZoom() {
    const { width, height } = this.scale.gameSize;
    this.cameras.main.setZoom(Math.min(width / VIEW_W, height / VIEW_H));
  }

  private drawLocation(loc: MapLocation) {
    this.add.image(loc.x, loc.y, `icon-${loc.type}`).setScale(0.92);
    // Radian label, placed outward from the map centre so it never covers the icon.
    const { playground } = this.opts.map;
    const ang = Math.atan2(loc.y - playground.y, loc.x - playground.x);
    const lx = loc.x + Math.cos(ang) * 100;
    const ly = loc.y + Math.sin(ang) * 100;
    const pill = this.add.graphics();
    pill.fillStyle(loc.type === "treasure" ? 0xfff3b0 : 0xffffff, 0.95);
    pill.fillRoundedRect(lx - 62, ly - 24, 124, 48, 24);
    this.add
      .text(lx, ly, loc.label, { fontFamily: FONT, fontSize: "30px", fontStyle: "bold", color: "#2b2b2b" })
      .setOrigin(0.5)
      .setResolution(2);
  }

  /** The "Water at π/3" banner, shown beside a location while the player is close to it.
   *  It sits exactly over the location's radian label, so the label simply grows into the banner. */
  private makeNearBanner() {
    this.nearBannerBg = this.add.graphics();
    this.nearBannerText = this.add
      .text(0, 0, "", { fontFamily: FONT, fontSize: "26px", fontStyle: "bold", color: "#1d1d1f" })
      .setOrigin(0.5)
      .setResolution(2);
    this.nearBanner = this.add.container(0, 0, [this.nearBannerBg, this.nearBannerText]).setDepth(20).setVisible(false);
  }

  private showNearBanner(loc: MapLocation | null) {
    this.nearLoc = loc;
    if (!loc) {
      this.nearBanner.setVisible(false);
      return;
    }
    this.nearBannerText.setText(`${RESOURCE_NAMES[loc.type]} at ${loc.label}`);
    const w = this.nearBannerText.width + 36;
    const h = 46;
    this.nearBannerBg.clear();
    this.nearBannerBg.fillStyle(0x000000, 0.18);
    this.nearBannerBg.fillRoundedRect(-w / 2 + 2, -h / 2 + 3, w, h, 14);
    this.nearBannerBg.fillStyle(loc.type === "treasure" ? 0xfff3b0 : 0xffffff, 1);
    this.nearBannerBg.lineStyle(3, loc.type === "treasure" ? 0xd4a017 : 0x2f6fd8, 1);
    this.nearBannerBg.fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    this.nearBannerBg.strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
    this.placeNearBanner();
    this.nearBanner.setVisible(true);
  }

  /** The banner takes the place of the location's radian label, on the outer side of the icon. */
  private placeNearBanner() {
    const loc = this.nearLoc!;
    const { playground } = this.opts.map;
    const ang = Math.atan2(loc.y - playground.y, loc.x - playground.x);
    this.nearBanner.setPosition(loc.x + Math.cos(ang) * 100, loc.y + Math.sin(ang) * 100);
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
    return this.add.container(0, 0, [shadow, body, eyeL, eyeR, tagBg, tag]).setDepth(10);
  }
}
