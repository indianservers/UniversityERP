namespace Institute_Management_Software;

// Matches the MT19937 seed and sampling used by Python's Random(0) for retry ordering.
internal sealed class ExamSeatingRandom
{
    private const int Count = 624;
    private readonly uint[] state = new uint[Count];
    private int index = Count;

    internal ExamSeatingRandom()
    {
        unchecked
        {
            state[0] = 19650218U;
            for (int n = 1; n < Count; n++)
                state[n] = 1812433253U * (state[n - 1] ^ (state[n - 1] >> 30)) + (uint)n;

            int i = 1;
            for (int k = 0; k < Count; k++)
            {
                state[i] = state[i] ^ ((state[i - 1] ^ (state[i - 1] >> 30)) * 1664525U);
                if (++i >= Count) { state[0] = state[Count - 1]; i = 1; }
            }
            for (int k = 0; k < Count - 1; k++)
            {
                state[i] = (state[i] ^ ((state[i - 1] ^ (state[i - 1] >> 30)) * 1566083941U)) - (uint)i;
                if (++i >= Count) { state[0] = state[Count - 1]; i = 1; }
            }
            state[0] = 0x80000000U;
        }
    }

    internal void Shuffle<T>(T[] items)
    {
        for (int i = items.Length - 1; i > 0; i--)
        {
            int j = Below(i + 1);
            (items[i], items[j]) = (items[j], items[i]);
        }
    }

    internal double NextDouble() => ((Next() >> 5) * 67108864.0 + (Next() >> 6)) / 9007199254740992.0;

    private int Below(int bound)
    {
        int bits = 0;
        for (int remaining = bound; remaining != 0; remaining >>= 1) bits++;
        uint result;
        do { result = Next() >> (32 - bits); } while (result >= bound);
        return (int)result;
    }

    private uint Next()
    {
        if (index >= Count)
        {
            for (int i = 0; i < Count; i++)
            {
                uint part = (state[i] & 0x80000000U) | (state[(i + 1) % Count] & 0x7fffffffU);
                state[i] = state[(i + 397) % Count] ^ (part >> 1) ^ ((part & 1) == 0 ? 0U : 0x9908b0dfU);
            }
            index = 0;
        }
        uint value = state[index++];
        value ^= value >> 11;
        value ^= (value << 7) & 0x9d2c5680U;
        value ^= (value << 15) & 0xefc60000U;
        return value ^ (value >> 18);
    }
}
