using System;
using System.Linq;
using System.Text;
using System.IO;
using System.Threading.Tasks;
using ManagerServer.Globalization;
using ManagerServer.Helpers;
using ManagerServer;
using ManagerServer.HttpHandlers.Businesses.Business;
using ManagerServer.Attributes;

namespace ManagerServer.HttpHandlers.Businesses
{
    [ProtoContract]
    [Title(nameof(Strings.Businesses))]
    [Guide("The `Businesses` tab is the first screen you see when you open the app. It serves as your gateway to access and manage all your business entities.")]
    [TopLevelTabScreenshot(icon: "fa-building", name: nameof(Strings.Businesses))]
    [Guide("This screen displays a list of all the businesses you have added. To work with a specific business, simply click on its name.")]
    [Header("Managing Businesses")]
    [Guide("To create a new business, click the `Add Business` button and select `Create New Business` from the drop-down menu.")]
    [LinkGuide("Learn more:", typeof(CreateNewBusiness))]
    [Guide("To import an existing business from a backup file, click the `Add Business` button, then select `Import Business`.")]
    [LinkGuide("Learn more:", typeof(ImportBusiness))]
    [Guide("To delete a business, click the `Remove Business` button. Be careful—this action cannot be undone.")]
    [LinkGuide("Learn more:", typeof(RemoveBusiness))]
    [Header("Data Management")]
    [Guide("Regular backups are essential to protect your data. If you use `Desktop Edition`, you must manually back up your businesses. `Cloud Edition` automatically backs up your data, but you can still create manual backups for extra security.")]
    [LinkGuide("Learn more:", typeof(Backup))]
    [Guide("Over time, as you add and delete transactions, customers, suppliers, and other data, your business file may become larger than necessary. You can compact the file size by clicking on the file size displayed next to any business name.")]
    [LinkGuide("Learn more:", typeof(Vacuum))]
    [Guide("If you use `Desktop Edition`, your data is stored in the default application data folder. The location varies by operating system, but you can move it by clicking the `Change Folder` button. This allows you to store your data in cloud-synced folders like Dropbox, OneDrive, Google Drive, or iCloud for automatic backup.")]
    [Header("User Access and Permissions")]
    [Guide("If you're logged in as an `Administrator` on `Cloud Edition` or `Server Edition`, you can see all businesses. Non-administrator users only see businesses assigned to them by the administrator through the `Users` tab.")]
    [LinkGuide("Learn more:", typeof(Users.Users))]
    [Header("Troubleshooting")]
    [Guide("Manager may refuse to open a business database if it has become corrupted.")]
    [LinkGuide("Learn more:", typeof(Corrupt))]
    [Guide("Manager cannot open business databases created with newer versions of the software. You must update your Manager version first.")]
    [LinkGuide("Learn more:", typeof(NewerVersionRequired))]
    public sealed class Businesses : Template
    {
        protected override async Task InnerGet()
        {
            try
            {
                ApplicationData.Businesses.Refresh();
            }
            catch (Exception ex)
            {
                using (Div(@class: "text-center p-8 text-red-800"))
                {
                    using (P()) Write(ex.InnerException?.Message ?? ex.Message);
                    using (P()) Write(ex.InnerException?.ToString() ?? ex.ToString());
                }
                return;
            }


            var businesses = ApplicationData.Businesses.GetAll();
            var currentUser = this.GetCurrentUser();
#if DEBUG
            if (MandiDevelopmentMode.Enabled && (currentUser == null || currentUser.Type == ManagerServer.Model.UserType.Administrator))
            {
                string E(string value) => System.Net.WebUtility.HtmlEncode(value ?? "غير متحقق");
                Write("<section dir='rtl' class='card p-4 m-4 print:hidden' style='border:1px solid #B88A40'><strong>MANDI ERP — مركز التطوير المحلي</strong><p>المواصفات: V4.2 | الأداء: PERF-00 / PERF-01 | الوحدة الحالية: INV-00 — تدقيق محرك المخزون وتأسيس التطوير | أساس المصدر: V0.6.8</p><p>معرّف آخر التزام قبل التشغيل: <span dir='ltr'>" + E(Environment.GetEnvironmentVariable("MANDI_DEV_COMMIT")) + "</span></p><p>حالة البناء والتشغيل: " + E(Environment.GetEnvironmentVariable("MANDI_DEV_BUILD")) + "</p><p>حالة القبول: غير معتمد بعد. بيانات تطوير منفصلة. لا تستخدم للحسابات الفعلية.</p><p>تحديث ملفات الواجهة المحددة: احفظ المستند ثم حدّث الصفحة يدوياً. تفاصيل المتطلبات والاختبارات في Documentation.</p><details><summary>خارطة المخزون — 21 وحدة (لا اعتماد قبل الاختبارات الفعلية)</summary><ol style='padding-inline-start:2em'><li>INV-00 — تثبيت بيئة التطوير وفحص محرك المخزون — قيد التحقق</li><li>INV-01 — إدارة التصنيفات الأصلية — القبول معلق</li><li>INV-02 — صفحة عرض الأصناف الاحترافية — القبول معلق</li><li>INV-03 — بطاقة الصنف المركزية — القبول معلق</li><li>INV-04 — الوحدات والتعبئة والتحويلات — القبول معلق</li><li>INV-05 — الصور المتعددة وصور العبوات — القبول معلق</li><li>INV-06 — الباركود الذكي — القبول معلق</li><li>INV-07 — المخازن والأرصدة حسب الموقع — القبول معلق</li><li>INV-08 — محرك اختيار الأصناف بالصور — القبول معلق</li><li>INV-09 — الاستلام بالصور — القبول معلق</li><li>INV-10 — الصرف بالصور وسند الصادر — القبول معلق</li><li>INV-11 — المناقلات والموافقات — القبول معلق</li><li>INV-12 — حجز كميات المخزون — القبول معلق</li><li>INV-13 — الدفعات وتواريخ الصلاحية — القبول معلق</li><li>INV-14 — الجرد والتسويات — القبول معلق</li><li>INV-15 — أوامر الإنتاج والوصفات — القبول معلق</li><li>INV-16 — الأرقام التسلسلية والتكلفة المستقلة — القبول معلق</li><li>INV-17 — ذكاء الموردين وأسعار الشراء — القبول معلق</li><li>INV-18 — التخطيط الذكي للمشتريات — القبول معلق</li><li>INV-19 — الحركات والتقارير المخزنية — القبول معلق</li><li>INV-20 — الاختبارات والتسريع والاعتماد — القبول معلق</li></ol><p>السجل التفصيلي: Documentation/INVENTORY-TRACKER-V4.1.tsv</p></details></section>");
            }
#endif


            if (currentUser != null && currentUser.Type == ManagerServer.Model.UserType.Restricted)
            {
                var currentUserBusinesses = currentUser.Businesses ?? new string[0];
                businesses = businesses.Where(x => currentUserBusinesses.Contains(x)).ToArray();
            }

            using (Div(@class: "p-8")) using (Div(@class: "flex flex-col space-y-4 max-w-prose mx-auto"))
            {
                using (Div(@class: "flex items-end gap-8 justify-between"))
                {
                    using (Div(@class: "font-semibold text-shadow text-lg text-neutral-400 px-3"))
                    {
                        using (Div(@class: "flex gap-4 items-center"))
                        {
                            using (Span()) Write(Strings.Businesses);
                            WriteHelp(ApplicationData.Businesses.GetAll().Length == 0);
                        }
                    }

                    if (currentUser == null || currentUser.Type == ManagerServer.Model.UserType.Administrator)
                    {
                        using (Div(@class: "flex gap-2 justify-end items-center print:hidden"))
                        {
                            using (Details(@class: "dropdown"))
                            {
                                using (Summary(@class: "btn btn-primary"))
                                {
                                    Write(Strings.AddBusiness);
                                }
                                using (Div(@class: "dropdown-menu"))
                                {
                                    using (A(href: new CreateNewBusiness().ToUrl(), @class: "dropdown-item"))
                                    {
                                        Write(Strings.CreateNewBusiness);
                                    }
                                    Hr(@class: "my-2");
                                    using (A(href: new ImportBusiness().ToUrl(), @class: "dropdown-item"))
                                    {
                                        Write(Strings.ImportBusiness);
                                    }
                                }
                            }

                            if (businesses.Any())
                            {
                                using (A(href: new RemoveBusiness().ToUrl(), @class: "btn btn-danger")) Write(Strings.RemoveBusiness);
                            }

                            using (A(href: new RemovedBusinesses().ToUrl(), @class: "opacity-25 hover:opacity-50 text-(--foreground)"))
                            {
                                I(@class: "fas fa-trash text-base");
                            }
                        }
                    }
                }

                if (businesses.Count() > 1)
                {
                    using (Div(@class: "flex flex-col space-y-4"))
                    {
                        Hr();
                        InputText(placeholder: Strings.Search, autofocus: true, @class: "p-1 rounded outline-none placeholder-shown:opacity-50", id: "search");
                    }
                }

                using (Table(@class: "font-semibold w-full"))
                {
                    if (!businesses.Any())
                    {
                        using (Tr())
                        {
                            using (Td(colspan: 3, @class: "p-0")) Hr();
                        }
                        using (Td(colspan: 3, style: "padding: 10px 0px"))
                        {
                            using (Div(@class: "text-center font-semibold text-neutral-300 p-32 text-xl"))
                            {
                                Write(Strings.Empty);
                            }
                        }
                        using (Tr())
                        {
                            using (Td(colspan: 3, @class: "p-0")) Hr();
                        }
                    }
                    else
                    {
                        char? lastChar = null;
                        foreach (var e in businesses.OrderBy(x => x))
                        {
                            var base64 = Convert.ToBase64String(System.Text.UTF8Encoding.UTF8.GetBytes(e)).TrimEnd(new char[] { '=' }).Replace('+', '-').Replace('/', '_');

                            var name = e;
                            if (string.IsNullOrEmpty(name)) name = "-";
                            var currentChar = name.ToUpper()[0];
                            if (lastChar != currentChar)
                            {
                                using (Tr())
                                {
                                    using (Td(colspan: 3, @class: "p-0")) Hr();
                                }
                            }
                            using (Tr(@class: "business"))
                            {
                                using (Td(@class: "p-4 text-neutral-400 w-0"))
                                {
                                    if (lastChar != currentChar) Write(currentChar.ToString());
                                }
                                using (Td(style: "padding: 10px"))
                                {
                                    using (A(href: new Start() { Business = e }.ToUrl(), style: "font-size: 14px", @class: "block font-semibold p-2")) Write(name);
                                }
                                using (Td(@class: "whitespace-nowrap text-right rtl:text-left text-neutral-300"))
                                {
                                    var length = await ApplicationData.Businesses.GetFileSize(e);
                                    using (Span(id: "size_" + base64))
                                    {
                                        if (length < 1024 * 1024)
                                        {
                                            using (A(new Vacuum() { Business = e }.ToUrl(), @class: "text-neutral-400")) Write(length / 1024 + " KB");
                                        }
                                        else
                                        {
                                            using (A(new Vacuum() { Business = e }.ToUrl(), @class: "text-neutral-500", style: "cursor: pointer")) Write(length / 1024 / 1024 + " MB");
                                        }
                                    }
                                }
                            }
                            if (lastChar != currentChar)
                            {
                                lastChar = currentChar;
                            }
                        }
                        using (Tr())
                        {
                            using (Td(colspan: 3, @class: "p-0")) Hr();
                        }
                    }
                }
            }

        }
    }
}
