using UnityEngine;

namespace SpaceTransport.Core
{
    public class GameManager : MonoBehaviour
    {
        public static GameManager Instance { get; private set; }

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

        private void Start()
        {
            Debug.Log("[GameManager] Gra uruchomiona.");
            Debug.Log($"[GameManager] Tick: {TickSystem.Instance?.CurrentTick}");
        }
    }
}
