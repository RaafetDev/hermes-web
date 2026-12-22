export type ProfileBuilderLocale = "en" | "ar";
export type ProfileBuilderMessage = keyof typeof english;

const english = {
  identityStep: "Identity", modelStep: "Model", skillsStep: "Skills", mcpStep: "MCP servers", reviewStep: "Review",
  stepOf: "Step {step} of 5", title: "Create a Hermes profile", close: "Close", loading: "Loading model and skill options…",
  identity: "Identity", profileName: "Profile name", description: "Description", descriptionPlaceholder: "What should this profile be used for?",
  modelConfiguration: "Model configuration", provider: "Provider", defaultProvider: "Use default provider", notAuthenticated: " (not authenticated)",
  model: "Model", defaultModel: "Use provider default", skills: "Skills",
  keepDefaultSkills: "Keep default skills and add skills from Hermes Hub", searchHubPlaceholder: "Search Hermes Hub skills…",
  searching: "Searching…", search: "Search", added: "Added", add: "Add", remove: "Remove",
  installedSkillsPrompt: "Choose installed skills to keep in this profile.", installedSkillFallback: "Installed skill",
  hubSkillFallback: "Hermes Hub skill", mcpServers: "MCP servers", attachMcp: "Optionally attach MCP servers to this profile.",
  name: "Name", transport: "Transport", command: "Command", arguments: "Arguments (comma separated)", url: "URL",
  addMcpServer: "Add MCP server", review: "Review", none: "None", defaultProviderReview: "Default provider",
  defaultModelReview: "Default model", defaultSkills: "Default skills", selectedInstalledSkills: "{count} selected installed skills",
  hubAdditions: "{count} Hub additions", cancel: "Cancel", back: "Back", next: "Next", creating: "Creating…", createProfile: "Create profile",
  nameRequired: "Profile name is required.", mcpNameRequired: "MCP server name is required.",
  stdioCommandRequired: "A command is required for stdio MCP servers.", sseUrlRequired: "A URL is required for SSE MCP servers.",
  modelSkillsUnavailable: "Model and skills services are unavailable for this profile.",
  builderLoadFailed: "Could not load profile builder data.", hubSearchFailed: "Could not search Hermes Hub skills.",
  createFailed: "Could not create profile."
} as const;

const arabic: Record<ProfileBuilderMessage, string> = {
  identityStep: "الهوية", modelStep: "النموذج", skillsStep: "المهارات", mcpStep: "خوادم MCP", reviewStep: "المراجعة",
  stepOf: "الخطوة {step} من 5", title: "إنشاء ملف Hermes شخصي", close: "إغلاق", loading: "جارٍ تحميل خيارات النماذج والمهارات…",
  identity: "الهوية", profileName: "اسم الملف الشخصي", description: "الوصف", descriptionPlaceholder: "ما الغرض من استخدام هذا الملف الشخصي؟",
  modelConfiguration: "إعداد النموذج", provider: "المزوّد", defaultProvider: "استخدام المزوّد الافتراضي", notAuthenticated: " (غير مصادق عليه)",
  model: "النموذج", defaultModel: "استخدام النموذج الافتراضي للمزوّد", skills: "المهارات",
  keepDefaultSkills: "الاحتفاظ بالمهارات الافتراضية وإضافة مهارات من Hermes Hub", searchHubPlaceholder: "ابحث عن مهارات Hermes Hub…",
  searching: "جارٍ البحث…", search: "بحث", added: "تمت الإضافة", add: "إضافة", remove: "إزالة",
  installedSkillsPrompt: "اختر المهارات المثبتة التي تريد الاحتفاظ بها في هذا الملف الشخصي.", installedSkillFallback: "مهارة مثبتة",
  hubSkillFallback: "مهارة من Hermes Hub", mcpServers: "خوادم MCP", attachMcp: "يمكنك إرفاق خوادم MCP بهذا الملف الشخصي اختياريًا.",
  name: "الاسم", transport: "وسيلة النقل", command: "الأمر", arguments: "المعاملات (مفصولة بفواصل)", url: "عنوان URL",
  addMcpServer: "إضافة خادم MCP", review: "مراجعة", none: "لا شيء", defaultProviderReview: "المزوّد الافتراضي",
  defaultModelReview: "النموذج الافتراضي", defaultSkills: "المهارات الافتراضية", selectedInstalledSkills: "{count} مهارات مثبتة محددة",
  hubAdditions: "{count} إضافات من Hub", cancel: "إلغاء", back: "رجوع", next: "التالي", creating: "جارٍ الإنشاء…", createProfile: "إنشاء الملف الشخصي",
  nameRequired: "اسم الملف الشخصي مطلوب.", mcpNameRequired: "اسم خادم MCP مطلوب.",
  stdioCommandRequired: "يلزم إدخال أمر لخوادم MCP من نوع stdio.", sseUrlRequired: "يلزم إدخال عنوان URL لخوادم MCP من نوع SSE.",
  modelSkillsUnavailable: "خدمتا النماذج والمهارات غير متاحتين لهذا الملف الشخصي.",
  builderLoadFailed: "تعذر تحميل بيانات منشئ الملف الشخصي.", hubSearchFailed: "تعذر البحث عن مهارات Hermes Hub.",
  createFailed: "تعذر إنشاء الملف الشخصي."
};

export function getProfileBuilderMessage(locale: ProfileBuilderLocale, key: ProfileBuilderMessage): string {
  return locale === "ar" ? arabic[key] : english[key];
}
