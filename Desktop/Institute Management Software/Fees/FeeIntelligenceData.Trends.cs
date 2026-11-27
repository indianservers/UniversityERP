namespace Institute_Management_Software;

internal static partial class FeeIntelligenceData
{
    internal sealed record Forecast(long? Projected, long Additional, int RemainingDays, string Explanation);
    internal sealed record Momentum(long? Current, long Prior, string Basis);
    internal sealed record CollectionTrends(Forecast Forecast, Momentum Momentum, int InvalidDates);

    internal static DateTime ReportingDay => TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, "India Standard Time").Date;

    internal static CollectionTrends Trends(Ledger complete, Ledger selection, DateTime day)
    {
        day = day.Date;
        var keys = new HashSet<(string, string)>(selection.Accounts.Select(account => account.Key));
        var history = complete.Entries.Where(entry => keys.Contains(entry.Account.Key)).ToArray();
        Entry[] Between(int from, int through) => history.Where(entry => entry.Date >= day.AddDays(from) &&
            entry.Date <= day.AddDays(through)).ToArray();
        int DaysWithCollections(Entry[] rows) => rows.Where(entry => !entry.Refund && entry.Amount > 0)
            .Select(entry => entry.Date).Distinct().Count();
        long Net(Entry[] rows) => Sum(rows.Select(entry => entry.Cash));

        int remaining = DateTime.DaysInMonth(day.Year, day.Month) - day.Day;
        var recent = Between(-29, 0);
        var forecast = new Forecast(null, 0, remaining, "At least three collection days in the last 30 days are required.");
        if (DaysWithCollections(recent) >= 3)
        {
            try
            {
                long cap = Sum(selection.Accounts.Select(account => account.Outstanding));
                decimal estimate = Math.Floor((decimal)Net(recent) / 30 * remaining + .5m);
                long additional = (long)Math.Min(cap, Math.Max(0, estimate));
                long projected = Exact(Sum(selection.Accounts.Select(account => account.Paid)) + additional);
                forecast = new Forecast(projected, additional, remaining,
                    "Last 30 calendar days’ net receipts divided by 30 and multiplied by remaining days, capped at outstanding.");
            }
            catch (InvalidOperationException)
            {
                forecast = forecast with { Explanation = "Projection exceeds exact reporting precision. Narrow the selected scope." };
            }
        }

        var currentWeek = Between(-7, -1);
        var priorWeek = Between(-14, -8);
        string basis = $"Completed seven-day windows {day.AddDays(-14):yyyy-MM-dd}–{day.AddDays(-8):yyyy-MM-dd} and " +
            $"{day.AddDays(-7):yyyy-MM-dd}–{day.AddDays(-1):yyyy-MM-dd}. All modes for matched fee accounts. Current day excluded.";
        var momentum = new Momentum(null, 0, basis);
        if (DaysWithCollections(currentWeek) >= 2 && DaysWithCollections(priorWeek) >= 2)
        {
            try
            {
                long current = Net(currentWeek);
                long prior = Net(priorWeek);
                _ = Exact(current - prior);
                momentum = new Momentum(current, prior, basis);
            }
            catch (InvalidOperationException)
            {
                momentum = momentum with { Basis = $"Collection momentum exceeds exact reporting precision. {basis}" };
            }
        }
        return new CollectionTrends(forecast, momentum, history.Count(entry => !entry.Date.HasValue || entry.Date > day));
    }
}
