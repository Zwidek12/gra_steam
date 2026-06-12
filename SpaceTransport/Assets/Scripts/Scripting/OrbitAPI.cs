using MoonSharp.Interpreter;
using UnityEngine;
using SpaceTransport.Core;

namespace SpaceTransport.Scripting
{
    /// <summary>
    /// Exposes orbit.* functions to Lua scripts.
    /// </summary>
    [MoonSharpUserData]
    public class OrbitAPI
    {
        public Table getPosition(string bodyId, Script script)
        {
            Vector2 pos = WorldSimulator.Instance.GetPosition(bodyId);
            Table t = new(script);
            t["x"] = pos.x;
            t["y"] = pos.y;
            return t;
        }

        public float getDistance(string bodyA, string bodyB)
        {
            return WorldSimulator.Instance.GetDistance(bodyA, bodyB);
        }

        public long getTransferWindow(string from, string to)
        {
            return WorldSimulator.Instance.GetTransferWindow(from, to);
        }

        public long currentTick()
        {
            return TickSystem.Instance.CurrentTick;
        }
    }
}
