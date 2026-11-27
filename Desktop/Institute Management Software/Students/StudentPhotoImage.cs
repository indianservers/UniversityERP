using System.Runtime.InteropServices;
using System.Windows.Media.Imaging;

namespace Institute_Management_Software;

internal static class StudentPhotoImage
{
    internal static (byte[] Bytes, Bitmap Preview) ReadUpload(string filename)
    {
        using var stream = File.OpenRead(filename);
        if (stream.Length > 2 * 1024 * 1024)
            throw new InvalidOperationException("Choose an image no larger than 2 MB.");
        using var reader = new BinaryReader(stream);
        byte[] bytes = reader.ReadBytes((int)stream.Length);
        var preview = Decode(bytes) ?? throw new InvalidOperationException("This photo could not be read. Try a JPEG or PNG image.");
        return (bytes, preview);
    }

    internal static Bitmap? Decode(byte[]? data)
    {
        if (data == null || data.Length == 0) return null;
        try
        {
            using var stream = new MemoryStream(data, false);
            if (!IsWebP(data)) return Clone(stream);

            var decoder = BitmapDecoder.Create(stream, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
            if (decoder.Frames.Count == 0) return null;
            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(decoder.Frames[0]);
            using var png = new MemoryStream();
            encoder.Save(png);
            png.Position = 0;
            return Clone(png);
        }
        catch (Exception error) when (error is ArgumentException or ExternalException or OutOfMemoryException or IOException
            or NotSupportedException or InvalidOperationException or FormatException)
        {
            return null;
        }
    }

    private static bool IsWebP(byte[] data) => data.Length >= 12 &&
        data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F' &&
        data[8] == 'W' && data[9] == 'E' && data[10] == 'B' && data[11] == 'P';

    private static Bitmap Clone(Stream stream)
    {
        using var image = Image.FromStream(stream, false, true);
        return new Bitmap(image);
    }
}
