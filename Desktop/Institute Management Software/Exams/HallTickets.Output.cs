using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Printing;
using System.Text;
using static Institute_Management_Software.HallTicketsData;

namespace Institute_Management_Software;

internal static class HallTicketsOutput
{
    internal sealed record Options(string Template,bool Photo,bool Instructions,bool Signatures,int PerPage,HallTicketDesign? Design = null, bool Qr = false);
    private const float CardWidth = 510;
    private const float CardHeight = 355;

    internal static Bitmap Preview(Ticket ticket,School school,Options options)
    {
        int designPages = options.Design?.Pages.Length ?? 1;
        int height = options.Design == null ? 710 : Math.Min(3200, (int)Math.Ceiling(1020 * options.Design.Height / options.Design.Width * designPages));
        var image = new Bitmap(1020,height,PixelFormat.Format24bppRgb);
        using var graphics = Graphics.FromImage(image);
        graphics.Clear(Color.White);
        try
        {
            float pageHeight = image.Height / (float)designPages;
            for (int page = 0; page < designPages; page++)
                DrawCard(graphics,new RectangleF(0,page*pageHeight,image.Width,pageHeight),ticket,school,options,page);
        }
        catch
        {
            image.Dispose();
            throw;
        }
        return image;
    }

    internal static void SavePdf(string target,Ticket[] tickets,School school,Options options) =>
        SaveAtomically(target,path=>FeeReportExport.PdfPages(path,595,842,(page,graphics,area)=>DrawPage(page,graphics,area,tickets,school,options)));

    internal static PrintDocument CreateDocument(Ticket[] tickets,School school,Options options)
    {
        var document = new PrintDocument { DocumentName = "Hall Tickets" };
        document.DefaultPageSettings.Margins = new Margins(34,34,34,34);
        if(document.PrinterSettings.IsValid)
        {
            var a4 = document.PrinterSettings.PaperSizes.Cast<PaperSize>().FirstOrDefault(size=>size.Kind==PaperKind.A4);
            if(a4!=null)document.DefaultPageSettings.PaperSize=a4;
        }
        int next = 0;
        document.BeginPrint += (_,_)=>next=0;
        document.PrintPage += (_,args)=>
        {
            DrawPage(next++,args.Graphics,args.MarginBounds,tickets,school,options);
            args.HasMorePages=next*options.PerPage<tickets.Length*(options.Design?.Pages.Length ?? 1);
        };
        return document;
    }

    internal static void SaveCsv(string target,Ticket[] tickets) => SaveAtomically(target,path=>
    {
        using var csv=new StreamWriter(path,false,new UTF8Encoding(true));
        csv.WriteLine("Hall Ticket,Seat,Student ID,Student Name,Father,Course,Section,Academic Year,Exam,Exam Center");
        foreach(var item in tickets)
            csv.WriteLine(string.Join(",",new[]{item.Number,item.Seat,item.Student.Id,item.Student.Name,item.Student.Father,
                item.Course,item.Student.Section,item.Year,item.Exam,item.Centre}.Select(Csv)));
    });

    private static string Csv(string text)
    {
        string clean=text.Replace("\r"," ").Replace("\n"," ");
        if(clean.TrimStart() is {Length:>0} trimmed && "=+-@".IndexOf(trimmed[0])>=0) clean="'"+clean;
        return "\"" + clean.Replace("\"","\u0022\u0022") + "\"";
    }

    private static void SaveAtomically(string target,Action<string> write)
    {
        string absolute=Path.GetFullPath(target);
        string temporary=Path.Combine(Path.GetDirectoryName(absolute)!,Path.GetRandomFileName());
        try
        {
            write(temporary);
            if(File.Exists(absolute))File.Replace(temporary,absolute,null);
            else File.Move(temporary,absolute);
        }
        finally {File.Delete(temporary);}
    }

    private static bool DrawPage(int page,Graphics graphics,RectangleF area,Ticket[] tickets,School school,Options options)
    {
        int start=page*options.PerPage;
        int pages = options.Design?.Pages.Length ?? 1;
        int count = tickets.Length * pages;
        if(start>=count)return false;
        float gap=options.PerPage==2?12:0;
        float height=(area.Height-gap*(options.PerPage-1))/options.PerPage;
        for(int i=0;i<options.PerPage&&start+i<count;i++)
            DrawCard(graphics,new RectangleF(area.Left,area.Top+i*(height+gap),area.Width,height),tickets[(start+i)/pages],school,options,(start+i)%pages);
        return true;
    }

    private static void DrawCard(Graphics graphics,RectangleF area,Ticket ticket,School school,Options options,int page)
    {
        if (options.Design is { } design)
        {
            CertificateTemplatePreview.DrawHallTicket(graphics, area, design, page, ticket, school, options);
            return;
        }
        float scale=Math.Min(area.Width/CardWidth,area.Height/CardHeight);
        float left=area.Left+(area.Width-CardWidth*scale)/2;
        var state=graphics.Save();
        graphics.TranslateTransform(left,area.Top);
        graphics.ScaleTransform(scale,scale);
        graphics.SmoothingMode=SmoothingMode.AntiAlias;
        Color accent=options.Template switch { "modern"=>Color.FromArgb(30,77,171),"compact"=>Color.FromArgb(40,60,59),_=>Color.FromArgb(32,46,68) };
        using var ink=new SolidBrush(Color.FromArgb(20,28,40));
        using var strong=new SolidBrush(accent);
        using var pale=new SolidBrush(options.Template=="compact"?Color.FromArgb(242,244,244):Color.FromArgb(235,241,253));
        using var frame=new Pen(accent,1.2f);
        using var schoolFont=new Font("Segoe UI",15,FontStyle.Bold,GraphicsUnit.Pixel);
        using var titleFont=new Font("Segoe UI",12,FontStyle.Bold,GraphicsUnit.Pixel);
        using var body=new Font("Segoe UI",10,FontStyle.Regular,GraphicsUnit.Pixel);
        using var small=new Font("Segoe UI",9,FontStyle.Regular,GraphicsUnit.Pixel);
        using var cell=new Font("Segoe UI",8,FontStyle.Regular,GraphicsUnit.Pixel);
        using var single=new StringFormat{LineAlignment=StringAlignment.Center,Trimming=StringTrimming.EllipsisCharacter,FormatFlags=StringFormatFlags.NoWrap};
        using var center=new StringFormat(single){Alignment=StringAlignment.Center};
        void Text(string text,Font font,Brush brush,float x,float y,float width,float height,bool middle=false)=>
            graphics.DrawString(text,font,brush,new RectangleF(x,y,width,height),middle?center:single);

        graphics.FillRectangle(Brushes.White,0,0,CardWidth,CardHeight);
        graphics.DrawRectangle(frame,1,1,CardWidth-2,CardHeight-2);
        graphics.FillRectangle(strong,1,1,CardWidth-2,4);
        using(var logo=StudentPhotoImage.Decode(school.Logo))
            if(logo!=null) DrawImage(graphics,logo,new RectangleF(11,10,41,43));
        Text(school.Name,schoolFont,strong,52,8,406,20,true);
        Text(school.Subline,small,ink,52,29,406,12,true);
        Text(string.Join(" · ",new[]{school.Address,school.Contact}.Where(value=>value.Length>0)),small,ink,52,42,406,10,true);
        graphics.FillRectangle(pale,10,56,490,22);
        Text("HALL TICKET",titleFont,strong,15,56,480,22,true);
        Text(ticket.Exam+" · "+ticket.Year,body,ink,12,82,436,14);
        Text("Student: "+ticket.Student.Name+"  ("+ticket.Student.Id+")",body,ink,12,97,436,14);
        Text("Class: "+ticket.Course+"    Section: "+ticket.Student.Section+"    Seat no.: "+ticket.Seat,body,ink,12,112,436,14);
        Text("Father / guardian: "+ticket.Student.Father,body,ink,12,127,436,14);
        Text("Ticket no.: "+ticket.Number,small,ink,12,142,436,12);
        Text("Exam center: "+ticket.Centre,small,ink,12,155,436,12);
        if(options.Photo)
        {
            var photoArea=new RectangleF(447,84,46,60);
            graphics.DrawRectangle(frame,photoArea.X,photoArea.Y,photoArea.Width,photoArea.Height);
            using var photo=StudentPhotoImage.Decode(ticket.Student.Photo);
            if(photo!=null)DrawImage(graphics,photo,photoArea);
            else Text("Photo",small,ink,447,84,46,60,true);
        }
        const float rowHeight=10;
        float y=170;
        graphics.FillRectangle(pale,10,y,490,rowHeight+2);
        Text("Subject",small,strong,15,y,240,rowHeight+2);
        Text("Date",small,strong,259,y,88,rowHeight+2);
        Text("Time",small,strong,348,y,147,rowHeight+2);
        y+=rowHeight+2;
        foreach(var item in ticket.Subjects.Take(12))
        {
            Text(item.Name,cell,ink,15,y,240,rowHeight);
            Text(item.Date,cell,ink,259,y,88,rowHeight);
            Text(item.Timing.Length>0?item.Timing:item.From+" – "+item.To,cell,ink,348,y,147,rowHeight);
            y+=rowHeight;
        }
        if(options.Instructions)
            foreach(string instruction in ticket.Instructions.Take(3))
            {
                Text(instruction,cell,ink,15,y,480,10);
                y+=10;
            }
        if(options.Signatures)
            for(int i=0;i<3;i++)
            {
                float x=25+i*161;
                graphics.DrawLine(frame,x,332,x+132,332);
                Text(new[]{school.Left,school.Centre,school.Right}[i],small,ink,x,335,132,14,true);
            }
        if (options.Qr) HallTicketQr.Draw(graphics, new RectangleF(451, 8, 43, 43), ticket, school);
        graphics.Restore(state);
    }

    private static void DrawImage(Graphics graphics,Image image,RectangleF area)
    {
        float scale=Math.Min(area.Width/image.Width,area.Height/image.Height);
        float w=image.Width*scale,h=image.Height*scale;
        graphics.DrawImage(image,new RectangleF(area.X+(area.Width-w)/2,area.Y+(area.Height-h)/2,w,h));
    }
}
