using System;
using UnityEngine;

namespace SpaceTransport.Core
{
    public class TickSystem : MonoBehaviour
    {
        public static TickSystem Instance { get; private set; }

        [Header("Simulation Settings")]
        [SerializeField] private float _realSecondsPerTick = 1f;
        [SerializeField] private int _speedMultiplier = 1;

        private float _tickTimer;

        public long CurrentTick { get; private set; }
        public int SpeedMultiplier => _speedMultiplier;

        public event Action<long> OnTick;

        private static readonly int[] AllowedSpeeds = { 1, 10, 100, 1000 };

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;
            DontDestroyOnLoad(gameObject);
        }

        private void Update()
        {
            float effectiveDelta = Time.deltaTime * _speedMultiplier;
            _tickTimer += effectiveDelta;

            while (_tickTimer >= _realSecondsPerTick)
            {
                _tickTimer -= _realSecondsPerTick;
                CurrentTick++;
                OnTick?.Invoke(CurrentTick);
            }
        }

        public void SetSpeed(int multiplier)
        {
            foreach (int allowed in AllowedSpeeds)
            {
                if (allowed == multiplier)
                {
                    _speedMultiplier = multiplier;
                    return;
                }
            }

            Debug.LogWarning($"[TickSystem] Niedozwolona prędkość: {multiplier}. Dozwolone: 1, 10, 100, 1000.");
        }

        public void Pause() => _speedMultiplier = 0;
        public void Resume() => _speedMultiplier = 1;
        public bool IsPaused => _speedMultiplier == 0;
    }
}
