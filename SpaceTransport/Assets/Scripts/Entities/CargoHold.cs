using System.Collections.Generic;
using UnityEngine;

namespace SpaceTransport.Entities
{
    public interface ICargoHold
    {
        int Capacity { get; }
        int UsedSpace { get; }
        int FreeSpace { get; }
        int GetAmount(string item);
        bool Load(string item, int amount);
        bool Unload(string item, int amount);
        void UnloadAll();
    }

    public class CargoHold : ICargoHold
    {
        private readonly Dictionary<string, int> _cargo = new();

        public int Capacity { get; }
        public int UsedSpace { get; private set; }
        public int FreeSpace => Capacity - UsedSpace;

        public CargoHold(int capacity)
        {
            Capacity = capacity;
        }

        public int GetAmount(string item)
        {
            _cargo.TryGetValue(item, out int amount);
            return amount;
        }

        public bool Load(string item, int amount)
        {
            if (amount <= 0 || amount > FreeSpace)
            {
                Debug.LogWarning($"[CargoHold] Nie można załadować {amount}x {item}. Wolne miejsce: {FreeSpace}");
                return false;
            }

            _cargo.TryGetValue(item, out int current);
            _cargo[item] = current + amount;
            UsedSpace += amount;
            return true;
        }

        public bool Unload(string item, int amount)
        {
            if (!_cargo.TryGetValue(item, out int current) || current < amount)
            {
                Debug.LogWarning($"[CargoHold] Nie można rozładować {amount}x {item}. Dostępne: {current}");
                return false;
            }

            _cargo[item] = current - amount;
            UsedSpace -= amount;

            if (_cargo[item] == 0)
                _cargo.Remove(item);

            return true;
        }

        public void UnloadAll()
        {
            _cargo.Clear();
            UsedSpace = 0;
        }
    }
}
