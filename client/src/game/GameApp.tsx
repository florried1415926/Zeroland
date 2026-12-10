import { useEffect, useRef } from "react";
import Phaser from "phaser";
import type { MapData } from "../../../shared/mapTypes";
import unitCircleMap from "../../../shared/maps/unit-circle.json";
import { WorldScene } from "./WorldScene";
import "./GameApp.css";

const MAP = unitCircleMap as MapData;

export default function GameApp() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: hostRef.current!,
      backgroundColor: "#7fbf68",
      scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
      scene: new WorldScene({ map: MAP, playerName: "You" }),
    });
    return () => game.destroy(true);
  }, []);

  return (
    <div className="game">
      <div ref={hostRef} className="game-canvas" />
      <div className="hud hud-top">
        <div className="hud-title">{MAP.name}</div>
        <div className="hud-sub">Preview · Milestone 2</div>
      </div>
      <div className="hud hud-bottom">
        Move with <kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>
      </div>
    </div>
  );
}
