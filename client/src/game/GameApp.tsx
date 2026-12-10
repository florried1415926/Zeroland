import { useEffect, useRef, useState } from "react";
import Phaser from "phaser";
import type { MapData, MapLocation } from "../../../shared/mapTypes";
import unitCircleMap from "../../../shared/maps/unit-circle.json";
import { WorldScene } from "./WorldScene";
import "./GameApp.css";

const MAP = unitCircleMap as MapData;

const RESOURCE_NAMES = { food: "Food", water: "Water", shelter: "Shelter", treasure: "Treasure" } as const;

export default function GameApp() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState<MapLocation | null>(null);

  useEffect(() => {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: hostRef.current!,
      backgroundColor: "#7fbf68",
      scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
      scene: new WorldScene({ map: MAP, playerName: "You", onNearLocation: setNear }),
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
      {near && (
        <div className="hud hud-near">
          <strong>{RESOURCE_NAMES[near.type]}</strong> at {near.label}
          <span className="hud-muted"> · questions arrive in Milestone 3</span>
        </div>
      )}
      <div className="hud hud-bottom">
        Move with <kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>
      </div>
    </div>
  );
}
