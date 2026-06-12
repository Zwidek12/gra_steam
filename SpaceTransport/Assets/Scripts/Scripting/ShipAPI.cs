using MoonSharp.Interpreter;
using UnityEngine;
using SpaceTransport.Core;
using SpaceTransport.Entities;

namespace SpaceTransport.Scripting
{
    /// <summary>
    /// Exposes ship.* functions to Lua scripts.
    /// </summary>
    [MoonSharpUserData]
    public class ShipAPI
    {
        private readonly Drone _drone;

        public ShipAPI(Drone drone)
        {
            _drone = drone;
        }

        public float getFuel() => _drone.FuelRatio;

        public int getCargoSpace() => _drone.Cargo.FreeSpace;

        public int getCargo(string item) => _drone.Cargo.GetAmount(item);

        public string getStatus() => _drone.State.ToString().ToLower();

        public Table getPosition(Script script)
        {
            Table t = new(script);
            t["x"] = _drone.transform.position.x;
            t["y"] = _drone.transform.position.y;
            return t;
        }

        public bool moveTo(string bodyId)
        {
            Vector2 target = WorldSimulator.Instance.GetPosition(bodyId);
            return _drone.MoveTo(target);
        }

        public bool moveToCoords(float x, float y)
        {
            return _drone.MoveTo(new Vector2(x, y));
        }

        public bool load(string item, int amount)
        {
            if (!_drone.Cargo.Load(item, amount)) return false;
            _drone.StartLoading(durationTicks: Mathf.CeilToInt(amount / 10f));
            return true;
        }

        public bool unload(string item, int amount)
        {
            if (!_drone.Cargo.Unload(item, amount)) return false;
            _drone.StartUnloading(durationTicks: Mathf.CeilToInt(amount / 10f));
            return true;
        }

        public void unloadAll()
        {
            int used = _drone.Cargo.UsedSpace;
            _drone.Cargo.UnloadAll();
            _drone.StartUnloading(durationTicks: Mathf.CeilToInt(used / 10f));
        }

        public void refuel() => _drone.StartRefueling(1f);

        public void refuelTo(float ratio) => _drone.StartRefueling(Mathf.Clamp01(ratio));

        public void sleep(int ticks)
        {
            // sleep is handled by ScriptRunner coroutine — this is a no-op marker
        }
    }
}
