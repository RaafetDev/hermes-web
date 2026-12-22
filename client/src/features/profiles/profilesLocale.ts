import type { ShellLocale } from "../../i18n/shellLocale";

const messages = {
  en: {
    title: "Profiles", subtitle: "Manage Hermes profiles and switch the active data scope.", refresh: "Refresh",
    hideHidden: "Hide hidden", showHidden: "Show hidden", createProfile: "Create profile", search: "Search profiles…",
    loading: "Loading profiles…", loadFailed: "Profiles could not be loaded.", retry: "Retry",
    noMatching: "No matching profiles", noProfiles: "No profiles found", trySearch: "Try another search or show hidden profiles.",
    getStarted: "Create a profile to get started.", active: "Active", default: "Default", hidden: "Hidden",
    autoDescription: "Auto description", noDescription: "No description provided.", skills: "skills",
    environmentConfigured: "Environment configured", gatewayRunning: "Gateway running", switching: "Switching…",
    useProfile: "Use profile", more: "More", clone: "Clone", editDescription: "Edit description", setModel: "Set model",
    editSoul: "Edit soul", autoDescribe: "Auto-describe", setupCommand: "Setup command", unhideLocally: "Unhide locally",
    hideLocally: "Hide locally", rename: "Rename", delete: "Delete", cloneFrom: "Clone from “{name}”.",
    newProfileName: "New profile name", newName: "New name", cancel: "Cancel", cloning: "Cloning…", renaming: "Renaming…",
    saving: "Saving…", save: "Save", providerSlug: "Provider slug", model: "Model",
    modelEndpointNote: "This uses the exact profile model endpoint. Provider/model picker integration is still pending.",
    loadingSoul: "Loading profile soul…", saveSoul: "Save soul", loadingSetup: "Loading setup command…",
    close: "Close", copyCommand: "Copy command", deleteQuestion: "Delete profile?",
    deleteWarning: "This permanently deletes profile “{name}”. This cannot be undone.", deleting: "Deleting…",
    deleteProfile: "Delete profile", profileNameRequired: "Profile name is required",
    failedLoad: "Failed to load profiles.", failedSoul: "Failed to load profile soul.",
    failedSetup: "Failed to load setup command.", setupCopied: "Setup command copied.",
    clipboardUnavailable: "Clipboard access is unavailable in this browser.",
    autoDescriptionFailed: "Auto-description failed: {reason}", autoDescribed: "Profile “{name}” auto-described.",
    operationFailed: "The profile operation failed.", created: "Profile “{name}” created",
    cloned: "Profile “{from}” cloned to “{to}”", renamed: "Profile renamed to “{name}”",
    descriptionUpdated: "Description updated for “{name}”", modelUpdated: "Model settings updated for “{name}”",
    soulUpdated: "Soul updated for “{name}”", deleted: "Profile “{name}” deleted",
    providerModelRequired: "Provider and model are required."
  },
  ar: {
    title: "الملفات الشخصية", subtitle: "إدارة ملفات Hermes الشخصية والتبديل بين نطاقات البيانات النشطة.", refresh: "تحديث",
    hideHidden: "إخفاء المخفية", showHidden: "إظهار المخفية", createProfile: "إنشاء ملف شخصي", search: "ابحث في الملفات الشخصية…",
    loading: "جارٍ تحميل الملفات الشخصية…", loadFailed: "تعذر تحميل الملفات الشخصية.", retry: "إعادة المحاولة",
    noMatching: "لا توجد ملفات مطابقة", noProfiles: "لم يتم العثور على ملفات شخصية", trySearch: "جرّب بحثًا آخر أو أظهر الملفات المخفية.",
    getStarted: "أنشئ ملفًا شخصيًا للبدء.", active: "نشط", default: "افتراضي", hidden: "مخفي",
    autoDescription: "وصف تلقائي", noDescription: "لم تتم إضافة وصف.", skills: "مهارات",
    environmentConfigured: "البيئة مهيأة", gatewayRunning: "البوابة قيد التشغيل", switching: "جارٍ التبديل…",
    useProfile: "استخدام الملف", more: "المزيد", clone: "استنساخ", editDescription: "تعديل الوصف", setModel: "تعيين النموذج",
    editSoul: "تعديل الشخصية", autoDescribe: "إنشاء وصف تلقائي", setupCommand: "أمر الإعداد", unhideLocally: "إلغاء الإخفاء محليًا",
    hideLocally: "إخفاء محليًا", rename: "إعادة تسمية", delete: "حذف", cloneFrom: "استنساخ من «{name}».",
    newProfileName: "اسم الملف الشخصي الجديد", newName: "الاسم الجديد", cancel: "إلغاء", cloning: "جارٍ الاستنساخ…", renaming: "جارٍ إعادة التسمية…",
    saving: "جارٍ الحفظ…", save: "حفظ", providerSlug: "معرّف المزوّد", model: "النموذج",
    modelEndpointNote: "يستخدم هذا نقطة نهاية النموذج الخاصة بالملف الشخصي. لا يزال دمج منتقي المزوّد والنموذج قيد الانتظار.",
    loadingSoul: "جارٍ تحميل شخصية الملف…", saveSoul: "حفظ الشخصية", loadingSetup: "جارٍ تحميل أمر الإعداد…",
    close: "إغلاق", copyCommand: "نسخ الأمر", deleteQuestion: "حذف الملف الشخصي؟",
    deleteWarning: "سيؤدي هذا إلى حذف الملف «{name}» نهائيًا. لا يمكن التراجع عن ذلك.", deleting: "جارٍ الحذف…",
    deleteProfile: "حذف الملف الشخصي", profileNameRequired: "اسم الملف الشخصي مطلوب",
    failedLoad: "فشل تحميل الملفات الشخصية.", failedSoul: "تعذر تحميل شخصية الملف الشخصي.",
    failedSetup: "تعذر تحميل أمر الإعداد.", setupCopied: "تم نسخ أمر الإعداد.",
    clipboardUnavailable: "الوصول إلى الحافظة غير متاح في هذا المتصفح.",
    autoDescriptionFailed: "فشل إنشاء الوصف التلقائي: {reason}", autoDescribed: "تم إنشاء وصف تلقائي للملف «{name}».",
    operationFailed: "تعذر تنفيذ عملية الملف الشخصي.", created: "تم إنشاء الملف «{name}»",
    cloned: "تم استنساخ «{from}» إلى «{to}»", renamed: "تمت إعادة تسمية الملف إلى «{name}»",
    descriptionUpdated: "تم تحديث وصف «{name}»", modelUpdated: "تم تحديث إعدادات نموذج «{name}»",
    soulUpdated: "تم تحديث شخصية «{name}»", deleted: "تم حذف الملف «{name}»",
    providerModelRequired: "المزوّد والنموذج مطلوبان."
  }
} as const;

export type ProfilesMessage = keyof typeof messages.en;
export function getProfilesMessage(locale: ShellLocale, key: ProfilesMessage): string {
  return messages[locale === "ar" ? "ar" : "en"][key];
}
