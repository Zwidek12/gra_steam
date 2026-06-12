using UnityEngine;
using SpaceTransport.Core;
using SpaceTransport.Scripting;

namespace SpaceTransport.Entities
{
    public class Drone : MonoBehaviour
    {
        [Header("Config")]
        [SerializeField] private string _droneId = "drone-01";
        [SerializeField] private int _cargoCapacity = 50;
        [SerializeField] private float _maxFuel = 100f;
        [SerializeField] private float _speed = 10f;
        [SerializeField] private int _instructionBudget = 20;

        [Header("Lua Script")]
        [SerializeField, TextArea(5, 15)] private string _luaScript = "";

        private ScriptRunner _scriptRunner;

        public string DroneId => _droneId;
        public DroneState State { get; private set; } = DroneState.Idle;
        public ICargoHold Cargo { get; private set; }
        public float Fuel { get; private set; }
        public float MaxFuel => _maxFuel;
        public float FuelRatio => _maxFuel > 0 ? Fuel / _maxFuel : 0f;
        public string LastError { get; private set; }

        private Vector2 _targetPosition;
        private long _moveStartTick;
        private long _moveEndTick;
        private long _busyUntilTick;

        private void Awake()
        {
            Cargo = new CargoHold(_cargoCapacity);
            Fuel = _maxFuel;
            _scriptRunner = new ScriptRunner(this, _instructionBudget);
        }

        private void OnEnable()
        {
            if (TickSystem.Instance != null)
                TickSystem.Instance.OnTick += OnTick;
        }

        private void OnDisable()
        {
            if (TickSystem.Instance != null)
                TickSystem.Instance.OnTick -= OnTick;
        }

        private void OnTick(long tick)
        {
            UpdateMovement(tick);

            if (State == DroneState.Error) return;
            if (tick < _busyUntilTick) return;

            if (State == DroneState.Loading || State == DroneState.Unloading || State == DroneState.Refueling)
                State = DroneState.Idle;

            _scriptRunner.ExecuteTick(tick, _luaScript);
        }

        private void UpdateMovement(long tick)
        {
            if (State != DroneState.Moving) return;

            if (tick >= _moveEndTick)
            {
                transform.position = new Vector3(_targetPosition.x, _targetPosition.y, 0f);
                State = DroneState.Idle;
                _scriptRunner.TriggerEvent("onDock", "");
            }
            else
            {
                float t = (float)(tick - _moveStartTick) / (_moveEndTick - _moveStartTick);
                Vector2 start = new(transform.position.x, transform.position.y);
                Vector2 interpolated = Vector2.Lerp(start, _targetPosition, t);
                transform.position = new Vector3(interpolated.x, interpolated.y, 0f);
            }
        }

        public bool MoveTo(Vector2 target)
        {
            if (State == DroneState.Moving) return false;

            long currentTick = TickSystem.Instance.CurrentTick;
            Vector2 current = new(transform.position.x, transform.position.y);
            float distance = Vector2.Distance(current, target);
            long travelTicks = Mathf.CeilToInt(distance / _speed);

            float fuelCost = distance * (1f + (float)Cargo.UsedSpace / _cargoCapacity) * 0.01f;
            if (Fuel < fuelCost)
            {
                SetError($"Za mało paliwa. Potrzeba: {fuelCost:F1}, dostępne: {Fuel:F1}");
                return false;
            }

            Fuel -= fuelCost;
            _targetPosition = target;
            _moveStartTick = currentTick;
            _moveEndTick = currentTick + travelTicks;
            State = DroneState.Moving;
            return true;
        }

        public void StartLoading(int durationTicks)
        {
            State = DroneState.Loading;
            _busyUntilTick = TickSystem.Instance.CurrentTick + durationTicks;
        }

        public void StartUnloading(int durationTicks)
        {
            State = DroneState.Unloading;
            _busyUntilTick = TickSystem.Instance.CurrentTick + durationTicks;
        }

        public void StartRefueling(float targetRatio)
        {
            float needed = (targetRatio * _maxFuel) - Fuel;
            if (needed <= 0) return;

            Fuel = Mathf.Min(_maxFuel, Fuel + needed);
            State = DroneState.Refueling;
            _busyUntilTick = TickSystem.Instance.CurrentTick + Mathf.CeilToInt(needed / 10f);
        }

        public void SetError(string message)
        {
            LastError = message;
            State = DroneState.Error;
            Debug.LogError($"[Drone {_droneId}] BŁĄD: {message}");
        }

        public void ClearError()
        {
            LastError = null;
            State = DroneState.Idle;
        }

        public void SetScript(string luaCode) => _luaScript = luaCode;

        private void OnDrawGizmosSelected()
        {
            if (State != DroneState.Moving) return;
            Gizmos.color = Color.cyan;
            Gizmos.DrawLine(transform.position, new Vector3(_targetPosition.x, _targetPosition.y, 0f));
        }
    }
}
