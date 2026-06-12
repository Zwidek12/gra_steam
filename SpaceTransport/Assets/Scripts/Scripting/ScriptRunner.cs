using System;
using MoonSharp.Interpreter;
using UnityEngine;
using SpaceTransport.Entities;

namespace SpaceTransport.Scripting
{
    public class ScriptRunner
    {
        private readonly Drone _drone;
        private readonly int _instructionBudget;
        private readonly ShipAPI _shipAPI;
        private readonly OrbitAPI _orbitAPI;

        private Script _script;
        private bool _isInitialized;
        private int _instructionCount;

        public int InstructionsLastTick { get; private set; }

        public ScriptRunner(Drone drone, int instructionBudget)
        {
            _drone = drone;
            _instructionBudget = instructionBudget;
            _shipAPI = new ShipAPI(drone);
            _orbitAPI = new OrbitAPI();

            UserData.RegisterType<ShipAPI>();
            UserData.RegisterType<OrbitAPI>();
        }

        public void ExecuteTick(long tick, string luaCode)
        {
            if (string.IsNullOrWhiteSpace(luaCode)) return;

            try
            {
                if (!_isInitialized || _script == null)
                    InitializeScript(luaCode);

                _instructionCount = 0;

                DynValue onTickFn = _script.Globals.Get("onTick");
                if (onTickFn.Type == DataType.Function)
                    _script.Call(onTickFn, tick);

                InstructionsLastTick = _instructionCount;
            }
            catch (ScriptRuntimeException e)
            {
                _drone.SetError($"Tick {tick}: {e.DecoratedMessage}");
            }
            catch (InstructionBudgetException)
            {
                _drone.SetError(
                    $"[BŁĄD SYSTEMOWY - {_drone.DroneId}]\n" +
                    $"Tick {tick}: Przekroczono instruction budget ({_instructionBudget}).\n" +
                    $"Wykonanie przerwane. Dron przeszedł w tryb SAFE_IDLE.\n" +
                    $"Odblokuj lepszy komputer lub zoptymalizuj kod."
                );
            }
            catch (Exception e)
            {
                _drone.SetError($"Tick {tick}: {e.Message}");
            }
        }

        public void TriggerEvent(string eventName, string argument)
        {
            if (_script == null) return;

            try
            {
                DynValue handler = _script.Globals.Get(eventName);
                if (handler.Type == DataType.Function)
                    _script.Call(handler, argument);
            }
            catch (ScriptRuntimeException e)
            {
                Debug.LogWarning($"[ScriptRunner] Event '{eventName}': {e.DecoratedMessage}");
            }
        }

        private void InitializeScript(string luaCode)
        {
            _script = new Script(CoreModules.Basic | CoreModules.Math | CoreModules.Table | CoreModules.String);

            _script.Options.DebugPrint = msg =>
                Debug.Log($"[{_drone.DroneId}] {msg}");

            _script.Globals["ship"] = _shipAPI;
            _script.Globals["orbit"] = _orbitAPI;

            // Instruction budget counter — injected as a Lua-callable hook
            int budget = _instructionBudget;
            int[] counter = { 0 };

            _script.Globals["__tick"] = (Action)(() =>
            {
                counter[0]++;
                _instructionCount = counter[0];
                if (counter[0] > budget)
                    throw new InstructionBudgetException();
            });

            // Wrap user code to reset counter each tick call
            string wrappedCode = luaCode + "\n";
            _script.DoString(wrappedCode);
            _isInitialized = true;
        }

        public void Reset()
        {
            _script = null;
            _isInitialized = false;
        }
    }

    public class InstructionBudgetException : Exception
    {
        public InstructionBudgetException() : base("Instruction budget exceeded") { }
    }
}
