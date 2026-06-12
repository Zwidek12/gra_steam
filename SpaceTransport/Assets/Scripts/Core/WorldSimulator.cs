using System.Collections.Generic;
using UnityEngine;
using SpaceTransport.Core;

namespace SpaceTransport.Core
{
    public interface ICelestialBody
    {
        string Id { get; }
        Vector2 GetPosition(long tick);
    }

    [System.Serializable]
    public class CircularOrbit : ICelestialBody
    {
        [field: SerializeField] public string Id { get; private set; }
        [SerializeField] private Vector2 _center;
        [SerializeField] private float _radius;
        [SerializeField] private float _periodTicks;
        [SerializeField] private float _phaseOffset;

        public Vector2 GetPosition(long tick)
        {
            float angle = (tick / _periodTicks + _phaseOffset) * 2f * Mathf.PI;
            return _center + new Vector2(Mathf.Cos(angle), Mathf.Sin(angle)) * _radius;
        }
    }

    public class WorldSimulator : MonoBehaviour
    {
        public static WorldSimulator Instance { get; private set; }

        [SerializeField] private List<CircularOrbit> _bodies = new();

        private readonly Dictionary<string, ICelestialBody> _bodyMap = new();

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;

            foreach (CircularOrbit body in _bodies)
                _bodyMap[body.Id] = body;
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

        private void OnTick(long tick) { }

        public Vector2 GetPosition(string bodyId, long tick = -1)
        {
            long targetTick = tick < 0 ? TickSystem.Instance.CurrentTick : tick;

            if (_bodyMap.TryGetValue(bodyId, out ICelestialBody body))
                return body.GetPosition(targetTick);

            Debug.LogWarning($"[WorldSimulator] Nieznane ciało: '{bodyId}'");
            return Vector2.zero;
        }

        public float GetDistance(string bodyA, string bodyB, long tick = -1)
        {
            return Vector2.Distance(
                GetPosition(bodyA, tick),
                GetPosition(bodyB, tick)
            );
        }

        public long GetTransferWindow(string from, string to, int searchRangeTicks = 2000)
        {
            long currentTick = TickSystem.Instance.CurrentTick;
            long bestTick = currentTick;
            float bestDistance = float.MaxValue;

            for (long t = currentTick; t < currentTick + searchRangeTicks; t++)
            {
                float dist = GetDistance(from, to, t);
                if (dist < bestDistance)
                {
                    bestDistance = dist;
                    bestTick = t;
                }
            }

            return bestTick;
        }
    }
}
