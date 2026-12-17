import type { AnomalyType, HalachicVerdict, Language } from '../types/stam';

export interface Translations {
  dir: 'ltr' | 'rtl';
  brand: string;
  nav: {
    studio: string;
    vault: string;
    dataset: string;
    billing: string;
    settings: string;
  };
  topbar: {
    credits: string;
    signIn: string;
    signOut: string;
    unlimited: string;
  };
  studio: {
    docType: string;
    scriptStyle: string;
    opticalGate: string;
    readiness: string;
    sharpness: string;
    glare: string;
    pixelDensity: string;
    overrideBlur: string;
    lowDensityBanner: string;
    blurBlockedBanner: string;
    thresholds: string;
    adaptiveC: string;
    dibukRatio: string;
    confidenceGate: string;
    runAnalysis: string;
    analyzing: string;
    uploadParchment: string;
    macroCamera: string;
    cameraCapture: string;
    pasteImage: string;
    loadDemo: string;
    dropHint: string;
    dropActive: string;
    loadingImage: string;
    downscaledTag: string;
    mobileTabControls: string;
    mobileTabCanvas: string;
    mobileTabAudit: string;
    pasteFallbackHint: string;
    pasteEmptyHint: string;
    nativeCameraBtn: string;
    dewarpMode: string;
    applyDewarp: string;
    resetCorners: string;
    viewOriginal: string;
    viewBinary: string;
    viewSkeleton: string;
    splitCurtain: string;
    auditDrawer: string;
    totalLetters: string;
    dibukCount: string;
    crackCount: string;
    sacredAlerts: string;
    chaserYeterDiff: string;
    anomaliesList: string;
    noAnomalies: string;
    physicalAuditBtn: string;
    certificateBtn: string;
    saveToVaultBtn: string;
    savedToVault: string;
    arbitratorProgress: string;
    locallyVerified: string;
    sentToArbitrator: string;
    estCost: string;
    kesidranAlertTitle: string;
    sacredLockTitle: string;
    runOfflinePreview: string;
    allLettersBtn: string;
    allLettersTitle: string;
    allLettersStrip: string;
    allLettersLines: string;
    allLinesFilter: string;
    resetViewBtn: string;
    openChildTestBtn: string;
    tapLetterHint: string;
    letterCleanStatus: string;
    letterFlaggedStatus: string;
    overlayTagsBtn: string;
    overlayBoxesBtn: string;
    expandStrip: string;
    collapseStrip: string;
    inputSectionTitle: string;
    changeSourceBtn: string;
    fineTuningTitle: string;
  };
  childTest: {
    title: string;
    subtitle: string;
    isolatedNotice: string;
    originalCrop: string;
    binaryMask: string;
    skeletonView: string;
    localScreening: string;
    blindArbitrator: string;
    reRunArbitrator: string;
    passChild: string;
    failChild: string;
    referRabbi: string;
    expertLabel: string;
    saveActiveLearning: string;
    confirmAndSave: string;
    close: string;
  };
  verdicts: Record<HalachicVerdict | 'pending', { label: string; hebrew: string }>;
  anomalies: Record<AnomalyType, { title: string; hebrew: string }>;
  vault: {
    title: string;
    subtitle: string;
    addItem: string;
    searchPlaceholder: string;
    allTypes: string;
    dueReminders: string;
    overdue: string;
    dueSoon: string;
    upToDate: string;
    torahTracker: string;
    inspectInStudio: string;
    deleteConfirm: string;
    emptyState: string;
    ownerName: string;
    locationLabel: string;
    publicMezuzah: string;
    nextCheck: string;
    lastChecked: string;
  };
  dataset: {
    title: string;
    subtitle: string;
    exportBtn: string;
    exporting: string;
    totalSamples: string;
    coveredClasses: string;
    targetAccuracy: string;
    balanceChart: string;
    galleryTitle: string;
    allScripts: string;
    allTags: string;
    emptyGallery: string;
    deleteSample: string;
  };
  billing: {
    title: string;
    subtitle: string;
    monthly: string;
    annual: string;
    save20: string;
    currentPlan: string;
    upgradePlan: string;
    cancelSub: string;
    creditPacksTitle: string;
    creditPacksSub: string;
    buyPack: string;
    invoicesTitle: string;
    checkoutTitle: string;
    payProvider: string;
    completePayment: string;
    quotaGateTitle: string;
    quotaGateBody: string;
  };
  settings: {
    title: string;
    subtitle: string;
    profileSection: string;
    fullName: string;
    role: string;
    soferLicense: string;
    defaultScript: string;
    saveProfile: string;
    arbitratorSection: string;
    arbitratorModel: string;
    arbitratorMode: string;
    onnxSection: string;
    uploadOnnx: string;
    onnxLoaded: string;
    onnxFallback: string;
    unloadOnnx: string;
    dbSection: string;
    copySql: string;
    sqlCopied: string;
  };
  auth: {
    signInTitle: string;
    signUpTitle: string;
    forgotTitle: string;
    email: string;
    password: string;
    fullName: string;
    roleLabel: string;
    googleSignIn: string;
    submitSignIn: string;
    submitSignUp: string;
    submitReset: string;
    resetSent: string;
    switchToSignUp: string;
    switchToSignIn: string;
    forgotLink: string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  ka: {
    dir: 'ltr',
    brand: "K'tav Vault Studio",
    nav: {
      studio: 'სტუდია',
      vault: 'საცავი (Vault)',
      dataset: 'Dataset Lab',
      billing: 'ტარიფები',
      settings: 'პარამეტრები',
    },
    topbar: {
      credits: 'კრედიტი',
      signIn: 'შესვლა',
      signOut: 'გასვლა',
      unlimited: 'ულიმიტო',
    },
    studio: {
      docType: 'დოკუმენტის ტიპი (סת"ם)',
      scriptStyle: 'კალიგრაფიის ტრადიცია (כתב)',
      opticalGate: 'ეტაპი 1 · ოპტიკური ხარისხის კარიბჭე',
      readiness: 'მზაობის ინდექსი',
      sharpness: 'სიმკვეთრე (Laplacian)',
      glare: 'ბლიკი / არეკვლა',
      pixelDensity: 'ასოს მედიანური სიმაღლე',
      overrideBlur: 'ექსპერტის გადაფარვა (Override)',
      lowDensityBanner:
        'ასოს სიმაღლე < 55px — მიკრო-ბზარების საიმედო აღმოსაჩენად გადაიღეთ უფრო ახლოდან (5–7 ხაზი ერთ კადრში).',
      blurBlockedBanner:
        'სურათი ზედმეტად ბუნდოვანია ზუსტი ჰალახური აუდიტისთვის. გადაიღეთ თავიდან ან ჩართეთ ექსპერტის გადაფარვა.',
      thresholds: 'OpenCV / არბიტრის კალიბრაცია',
      adaptiveC: 'ადაპტური ზღურბლი (C)',
      dibukRatio: 'დიბუკის სიგანის კოეფიციენტი',
      confidenceGate: 'ლოკალური ONNX ზღვარი',
      runAnalysis: '4-ეტაპიანი ჰალახური აუდიტი',
      analyzing: 'მიმდინარეობს ანალიზი...',
      uploadParchment: 'ატვირთვა',
      macroCamera: 'მაკრო კამერა',
      cameraCapture: 'კამერა',
      pasteImage: 'ჩასმა',
      loadDemo: 'ნიმუში',
      dropHint: 'ჩააგდეთ ფოტო (JPEG, PNG, WebP) ან Ctrl+V',
      dropActive: 'გაუშვით ფოტო ჩასატვირთად',
      loadingImage: 'იტვირთება და მუშავდება სურათი...',
      downscaledTag: 'ოპტიმიზებული',
      mobileTabControls: 'კალიბრაცია',
      mobileTabCanvas: 'ტილო',
      mobileTabAudit: 'აუდიტი',
      pasteFallbackHint:
        'ბრაუზერმა ბუფერზე პირდაპირი წვდომა დაბლოკა — დააჭირეთ Ctrl+V (ან Cmd+V) სურათის ჩასასმელად.',
      pasteEmptyHint: 'ბუფერში სურათი ვერ მოიძებნა. დააკოპირეთ JPEG, PNG ან WebP სურათი.',
      nativeCameraBtn: 'ტელეფონის კამერით გადაღება',
      dewarpMode: 'გასწორება',
      applyDewarp: 'გასწორების გამოყენება',
      resetCorners: 'განულება',
      viewOriginal: 'ორიგინალი',
      viewBinary: 'ბინარული',
      viewSkeleton: 'სკელეტონი',
      splitCurtain: 'ფარდა',
      auditDrawer: 'ჰალახური აუდიტი და დიაგნოსტიკა',
      totalLetters: 'სულ ასო',
      dibukCount: 'დიბუკი (דיבוק)',
      crackCount: 'ბზარი (הפסק)',
      sacredAlerts: 'שם קודש',
      chaserYeterDiff: 'חסרות ויתרות · ტექსტის შედარება (RTL)',
      anomaliesList: 'აღმოჩენილი ანომალიები',
      noAnomalies: 'ყველა ასო შეესაბამება ჰალახურ სტანდარტს (כשר למהדרין).',
      physicalAuditBtn: 'בתים ורצועות აუდიტი',
      certificateBtn: 'სერტიფიკატი (תעודה)',
      saveToVaultBtn: 'საცავში შენახვა',
      savedToVault: 'შენახულია საცავში',
      arbitratorProgress: 'ბრმა Gemini 4 არბიტრი',
      locallyVerified: 'ლოკალურად დამოწმდა',
      sentToArbitrator: 'არბიტრზე გაიგზავნა',
      estCost: 'სავარაუდო ხარჯი',
      kesidranAlertTitle: 'კესიდრანის კრიტიკული ბლოკი (פסול משום כסדרן)',
      sacredLockTitle: 'წმინდა სახელის დაცვა (זהירות — שם הקודש! אסור למחוק)',
      runOfflinePreview: 'გადართვა Offline Preview-ზე',
      allLettersBtn: 'ყველა ასო',
      allLettersTitle: 'ყველა ასო (მარჯვნიდან მარცხნივ · RTL)',
      allLettersStrip: 'ზოლი',
      allLettersLines: 'ხაზებით',
      allLinesFilter: 'ყველა',
      resetViewBtn: '100% / განულება',
      openChildTestBtn: 'ბავშვის ტესტი',
      tapLetterHint: 'შეეხეთ ნებისმიერ ასოს მოსაახლოებლად',
      letterCleanStatus: 'სუფთა',
      letterFlaggedStatus: 'ანომალია',
      overlayTagsBtn: 'ტეგები (#)',
      overlayBoxesBtn: 'ჩარჩოები',
      expandStrip: 'გაშლა',
      collapseStrip: 'ჩაკეცვა',
      inputSectionTitle: 'კლაფის წყარო',
      changeSourceBtn: 'წყარო / შეცვლა',
      fineTuningTitle: 'დამატებითი პარამეტრები',
    },
    childTest: {
      title: 'ბავშვის ტესტი (תינוק דלא חכים ולא טיפש)',
      subtitle: 'იზოლირებული ასოს ნულოვანი-კონტექსტის ინსპექტორი',
      isolatedNotice:
        'ყველა მეზობელი ასო მკაცრად დაფარულია თეთრი ნიღბით — კონტექსტური ჰალუცინაციის გამორიცხვისთვის.',
      originalCrop: 'ორიგინალი',
      binaryMask: 'ბინარული',
      skeletonView: 'სკელეტონი',
      localScreening: 'ეტაპი 3 · ლოკალური სკრინინგი',
      blindArbitrator: 'ეტაპი 4 · ბრმა Gemini 4 არბიტრი',
      reRunArbitrator: 'არბიტრის გაშვება',
      passChild: 'ბავშვმა სწორად წაიკითხა (כשר)',
      failChild: 'ვერ წაიკითხა (פסול)',
      referRabbi: 'რაბინის განხილვა (שאלת רב)',
      expertLabel: 'ექსპერტის ვერიფიკაცია (Active Learning)',
      saveActiveLearning: 'შეინახე ტრენინგის ბაზაში (Active Learning)',
      confirmAndSave: 'დადასტურება და შენახვა',
      close: 'დახურვა',
    },
    verdicts: {
      mehadrin: { label: 'ქაშერ ლემეჰადრინ', hebrew: 'כשר למהדרין' },
      provisional_clean: {
        label: 'წინასწარი: აშკარა წუნი არ ჩანს (საჭიროებს გადამოწმებას)',
        hebrew: 'בדיקה ראשונית — נראה כשר (טעון בדיקה מקרוב / חיה)',
      },
      bdieved: { label: 'ქაშერ ბედიევედ', hebrew: 'כשר בדיעבד' },
      needs_repair: { label: 'საჭიროებს შესწორებას', hebrew: 'טעון תיקון' },
      rabbi_review: { label: 'რაბინის კითხვა', hebrew: 'שאלת רב' },
      pasul: { label: 'ფასულ / არაკაშერული', hebrew: 'פסול' },
      pending: { label: 'შემოწმების მოლოდინში', hebrew: 'ממתין לבדיקה' },
    },
    anomalies: {
      body_dibuk: { title: 'ტანის დიბუკი (მელნის შეერთება)', hebrew: 'דיבוק בגוף האות' },
      tagin_contact: { title: 'ტაგინის გვირგვინის შეხება', hebrew: 'נגיעת תגין בלבד' },
      interline_proximity: { title: 'ხაზთაშორისი სიახლოვე (გამადიდებლით გადამოწმება)', hebrew: 'בדיקה מקרוב (בין שורות)' },
      ink_fading: { title: 'მელნის სიმკვრივის შემცირება / გაღიავება', hebrew: 'דהיית דיו / בדיקה באור' },
      hefsek_crack: { title: 'ჰეფსეკი / მიკრო-ბზარი', hebrew: 'הפסק / שבר' },
      internal_touch: { title: 'შიდა თვითშეხება (მაგ. ה→ח)', hebrew: 'נגיעה פנימית' },
      confusable_form: { title: 'მსგავსი ასოს რისკი (צורת האות)', hebrew: 'ספק צורת האות' },
      chaser_missing: { title: 'გამოტოვებული ასო (ხასერ)', hebrew: 'חסר' },
      yeter_extra: { title: 'ზედმეტი ასო (იეთერ)', hebrew: 'יתר' },
      tagin_missing: { title: 'ტაგინის გვირგვინის შემოწმება', hebrew: 'בדיקת תגין' },
      parchment_hole: { title: 'პერგამენტის ნახვრეტი (ნეკევ)', hebrew: 'נקב בקלף' },
    },
    vault: {
      title: 'STAM ციფრული საცავი (Vault)',
      subtitle: 'მეზუზების 3.5-წლიანი შეხსენებები, თფილინის აღრიცხვა და სეფერ თორას 245-სვეტიანი ტრეკერი',
      addItem: 'ახალი STAM ერთეული',
      searchPlaceholder: 'ძიება მფლობელით, ოთახით ან ტიპით...',
      allTypes: 'ყველა ტიპი',
      dueReminders: 'პერიოდული შემოწმების შეხსენებები',
      overdue: 'ვადაგასულია',
      dueSoon: 'მალე უწევს',
      upToDate: 'აქტუალურია',
      torahTracker: 'სეფერ თორას 245-სვეტიანი აუდიტი',
      inspectInStudio: 'გახსნა სტუდიაში',
      deleteConfirm: 'წაშლა',
      emptyState: 'საცავში ჩანაწერი ვერ მოიძებნა. დაამატეთ პირველი მეზუზა, თფილინი ან სეფერ თორა.',
      ownerName: 'მფლობელი / სინაგოგა',
      locationLabel: 'ოთახი / იდენტიფიკატორი',
      publicMezuzah: 'საზოგადოებრივი მეზუზა (50 წელში 2-ჯერ)',
      nextCheck: 'შემდეგი შემოწმება',
      lastChecked: 'ბოლო აუდიტი',
    },
    dataset: {
      title: 'Active Learning Dataset Lab',
      subtitle: 'ექსპერტის მიერ ვერიფიცირებული 64×64 ნიმუშები ლოკალური ONNX მოდელის 98%+ სიზუსტემდე გადასამზადებლად',
      exportBtn: 'ONNX ტრენინგის პაკეტის ექსპორტი (ZIP)',
      exporting: 'პაკეტირება...',
      totalSamples: 'სულ ნიმუში',
      coveredClasses: 'დაფარული კლასი',
      targetAccuracy: 'სამიზნე ONNX სიზუსტე',
      balanceChart: '28 კლასის ბალანსი (א–ת + DAMAGED)',
      galleryTitle: 'ვერიფიცირებული 64×64 ფრაგმენტების გალერეა',
      allScripts: 'ყველა კალიგრაფია',
      allTags: 'ყველა თეგი',
      emptyGallery: 'ნიმუშები ჯერ არ არის. დაადასტურეთ ასო ბავშვის ტესტის ინსპექტორიდან.',
      deleteSample: 'წაშლა',
    },
    billing: {
      title: 'გამოწერები და კრედიტების პაკეტები',
      subtitle: 'ჰიბრიდული მონეტიზაცია სოფერებისთვის, მაქონებისა და კერძო მფლობელებისთვის',
      monthly: 'ყოველთვიური',
      annual: 'წლიური',
      save20: '-20% ფასდაკლება',
      currentPlan: 'აქტიური გეგმა',
      upgradePlan: 'გეგმის არჩევა',
      cancelSub: 'გამოწერის გაუქმება',
      creditPacksTitle: 'ერთჯერადი კრედიტების პაკეტები (ვადა არ გასდის)',
      creditPacksSub: 'იდეალურია სეზონური მეზუზების შემოწმებისთვის ან სრული სეფერ თორას აუდიტისთვის',
      buyPack: 'შეძენა',
      invoicesTitle: 'ტრანზაქციებისა და ინვოისების ისტორია',
      checkoutTitle: 'უსაფრთხო გადახდა',
      payProvider: 'გადახდის პროვაიდერი',
      completePayment: 'გადახდის დადასტურება',
      quotaGateTitle: 'სკანირების კვოტა ამოწურულია',
      quotaGateBody: 'თქვენ ამოწურეთ Starter გეგმის ყოველთვიური ლიმიტი. გააგრძელეთ Sofer Pro გეგმით ან შეიძინეთ კრედიტების პაკეტი.',
    },
    settings: {
      title: 'პარამეტრები და ძრავის კონფიგურაცია',
      subtitle: 'სოფერის პროფილი, Gemini 4 არბიტრის არჩევა, ლოკალური ONNX მოდელი და PostgreSQL სქემა',
      profileSection: 'სოფერის პროფილი და ბეჭედი',
      fullName: 'სახელი და გვარი',
      role: 'როლი',
      soferLicense: 'სოფერის ლიცენზია / ბეჭდის ID',
      defaultScript: 'ძირითადი კალიგრაფია',
      saveProfile: 'პროფილის შენახვა',
      arbitratorSection: 'ეტაპი 4 · Gemini 4 Vision არბიტრი',
      arbitratorModel: 'არბიტრის მოდელი',
      arbitratorMode: 'მუშაობის რეჟიმი',
      onnxSection: 'ეტაპი 3 · ლოკალური ONNX მოდელი ($0)',
      uploadOnnx: '.onnx მოდელის ჩატვირთვა ([1,1,64,64])',
      onnxLoaded: 'აქტიური ONNX მოდელი',
      onnxFallback: 'გეომეტრიული + სტრუქტურული სკრინინგის რეჟიმი',
      unloadOnnx: 'მოდელის გამორთვა',
      dbSection: 'მონაცემთა ბაზა (IndexedDB Preview + Supabase SQL)',
      copySql: 'schema.sql კოპირება',
      sqlCopied: 'დაკოპირებულია',
    },
    auth: {
      signInTitle: 'სისტემაში შესვლა',
      signUpTitle: 'ანგარიშის შექმნა',
      forgotTitle: 'პაროლის აღდგენა',
      email: 'ელ-ფოსტა',
      password: 'პაროლი',
      fullName: 'სახელი და გვარი',
      roleLabel: 'ანგარიშის როლი',
      googleSignIn: 'Google-ით გაგრძელება',
      submitSignIn: 'შესვლა',
      submitSignUp: 'რეგისტრაცია',
      submitReset: 'ბმულის გაგზავნა',
      resetSent: 'აღდგენის ინსტრუქცია გაგზავნილია (Preview რეჟიმი).',
      switchToSignUp: 'არ გაქვთ ანგარიში? რეგისტრაცია',
      switchToSignIn: 'უკვე გაქვთ ანგარიში? შესვლა',
      forgotLink: 'დაგავიწყდათ პაროლი?',
    },
  },

  he: {
    dir: 'rtl',
    brand: "K'tav Vault Studio",
    nav: {
      studio: 'סטודיו בדיקה',
      vault: 'כספת סת"ם',
      dataset: 'מעבדת אימון',
      billing: 'מנויים',
      settings: 'הגדרות',
    },
    topbar: {
      credits: 'קרדיטים',
      signIn: 'התחברות',
      signOut: 'התנתקות',
      unlimited: 'ללא הגבלה',
    },
    studio: {
      docType: 'סוג כתב הסת"ם',
      scriptStyle: 'מסורת הכתב',
      opticalGate: 'שלב 1 · שער איכות אופטית',
      readiness: 'ציון מוכנות',
      sharpness: 'חדות (Laplacian)',
      glare: 'השתקפות / בוהק',
      pixelDensity: 'גובה אות חציוני',
      overrideBlur: 'עקיפת מומחה (Override)',
      lowDensityBanner:
        'גובה אות < 55px — לגילוי אמין של סדקים דקים יש לצלם מקרוב יותר (5–7 שורות בכל פריים).',
      blurBlockedBanner:
        'התמונה מטושטשת מדי לבדיקה הלכתית מדויקת. צלם שוב או הפעל עקיפת מומחה.',
      thresholds: 'כיול OpenCV וארביטר',
      adaptiveC: 'סף אדפטיבי (C)',
      dibukRatio: 'יחס רוחב לדיבוק',
      confidenceGate: 'סף ביטחון ONNX מקומי',
      runAnalysis: 'הפעל בדיקה הלכתית (4 שלבים)',
      analyzing: 'מנתח קלף...',
      uploadParchment: 'העלאה',
      macroCamera: 'מצלמת מאקרו',
      cameraCapture: 'מצלמה',
      pasteImage: 'הדבקה',
      loadDemo: 'דוגמה',
      dropHint: 'גרור תמונת קלף (JPEG, PNG, WebP) או Ctrl+V',
      dropActive: 'שחרר תמונה לטעינה לקנבס',
      loadingImage: 'טוען ומעבד את התמונה...',
      downscaledTag: 'מותאם',
      mobileTabControls: 'כיול',
      mobileTabCanvas: 'קנבס',
      mobileTabAudit: 'אבחון',
      pasteFallbackHint:
        'הדפדפן חסם גישה ישירה ללוח — לחץ Ctrl+V (או Cmd+V) להדבקת התמונה.',
      pasteEmptyHint: 'לא נמצאה תמונה בלוח. העתק תמונת JPEG, PNG או WebP ונסה שוב.',
      nativeCameraBtn: 'צלם במצלמת המכשיר',
      dewarpMode: 'יישור 4 פינות',
      applyDewarp: 'החל יישור',
      resetCorners: 'איפוס',
      viewOriginal: 'מקור',
      viewBinary: 'מסכה בינארית',
      viewSkeleton: 'שלד (Skeleton)',
      splitCurtain: 'וילון השוואה',
      auditDrawer: 'אבחון והגהת סת"ם',
      totalLetters: 'סה"כ אותיות',
      dibukCount: 'דיבוקים',
      crackCount: 'הפסקים / סדקים',
      sacredAlerts: 'שמות הקודש',
      chaserYeterDiff: 'חסרות ויתרות · השוואה לטקסט המקור',
      anomaliesList: 'ממצאים וחריגות',
      noAnomalies: 'כל האותיות עברו בדיקה בהצלחה (כשר למהדרין).',
      physicalAuditBtn: 'בדיקת בתים ורצועות',
      certificateBtn: 'תעודת בדיקה',
      saveToVaultBtn: 'שמור בכספת',
      savedToVault: 'נשמר בכספת',
      arbitratorProgress: 'ארביטר עיוור Gemini 4',
      locallyVerified: 'אומתו מקומית',
      sentToArbitrator: 'נשלחו לארביטר',
      estCost: 'עלות משוערת',
      kesidranAlertTitle: 'התראת כסדרן קריטית (פסול — אין תקנה משום כסדרן)',
      sacredLockTitle: 'זהירות — שם הקודש! אסור למחוק ללא שאלת רב',
      runOfflinePreview: 'עבור לתצוגת Offline Preview',
      allLettersBtn: 'כל האותיות',
      allLettersTitle: 'כל האותיות (מימין לשמאל · RTL)',
      allLettersStrip: 'רצועה',
      allLettersLines: 'לפי שורות',
      allLinesFilter: 'הכל',
      resetViewBtn: '100% / איפוס',
      openChildTestBtn: 'בדיקת תינוק',
      tapLetterHint: 'הקש על כל אות להגדלה',
      letterCleanStatus: 'תקין',
      letterFlaggedStatus: 'חריגה',
      overlayTagsBtn: 'תגיות (#)',
      overlayBoxesBtn: 'מסגרות',
      expandStrip: 'הרחב',
      collapseStrip: 'כווץ',
      inputSectionTitle: 'מקור הקלף',
      changeSourceBtn: 'מקור / החלף',
      fineTuningTitle: 'כוונון מתקדם',
    },
    childTest: {
      title: 'בדיקת תינוק דלא חכים ולא טיפש',
      subtitle: 'בידוד מוחלט של אות בודדת ללא הקשר',
      isolatedNotice: 'כל האותיות השכנות מוסתרות בלבן טהור למניעת השלמה מההקשר.',
      originalCrop: 'מקור',
      binaryMask: 'מסכה',
      skeletonView: 'שלד',
      localScreening: 'שלב 3 · סריקה מקומית',
      blindArbitrator: 'שלב 4 · ארביטר עיוור Gemini 4',
      reRunArbitrator: 'הפעל ארביטר',
      passChild: 'התינוק קרא כראוי (כשר)',
      failChild: 'נכשל בקריאה (פסול)',
      referRabbi: 'הפנה לשאלת רב',
      expertLabel: 'אימות מגיה (Active Learning)',
      saveActiveLearning: 'שמור במאגר האימון (Active Learning)',
      confirmAndSave: 'אשר ושמור',
      close: 'סגור',
    },
    verdicts: {
      mehadrin: { label: 'כשר למהדרין', hebrew: 'כשר למהדרין' },
      provisional_clean: {
        label: 'בדיקה ראשונית — נראה כשר (טעון בדיקה מקרוב / חיה)',
        hebrew: 'בדיקה ראשונית — נראה כשר (טעון בדיקה מקרוב / חיה)',
      },
      bdieved: { label: 'כשר בדיעבד', hebrew: 'כשר בדיעבד' },
      needs_repair: { label: 'טעון תיקון', hebrew: 'טעון תיקון' },
      rabbi_review: { label: 'שאלת רב', hebrew: 'שאלת רב' },
      pasul: { label: 'פסול', hebrew: 'פסול' },
      pending: { label: 'ממתין לבדיקה', hebrew: 'ממתין לבדיקה' },
    },
    anomalies: {
      body_dibuk: { title: 'דיבוק בגוף האות', hebrew: 'דיבוק בגוף האות' },
      tagin_contact: { title: 'נגיעת תגין בלבד', hebrew: 'נגיעת תגין בלבד' },
      interline_proximity: { title: 'קרבה בין שורות (בדיקה מקרוב)', hebrew: 'בדיקה מקרוב (בין שורות)' },
      ink_fading: { title: 'דהיית דיו / בדיקה באור', hebrew: 'דהיית דיו' },
      hefsek_crack: { title: 'הפסק / סדק דק בדיו', hebrew: 'הפסק / שבר' },
      internal_touch: { title: 'נגיעה פנימית (כגון ה→ח)', hebrew: 'נגיעה פנימית' },
      confusable_form: { title: 'ספק צורת האות', hebrew: 'ספק צורת האות' },
      chaser_missing: { title: 'אות חסרה', hebrew: 'חסר' },
      yeter_extra: { title: 'אות יתרה', hebrew: 'יתר' },
      tagin_missing: { title: 'בדיקת תגין', hebrew: 'בדיקת תגין' },
      parchment_hole: { title: 'נקב בקלף', hebrew: 'נקב בקלף' },
    },
    vault: {
      title: 'כספת סת"ם דיגיטלית',
      subtitle: 'מעקב בדיקות מזוזה (פעמיים ב-7 שנים), תפילין ומעקב 245 עמודי ספר תורה',
      addItem: 'הוסף פריט סת"ם',
      searchPlaceholder: 'חיפוש לפי בעלים, מיקום או סוג...',
      allTypes: 'כל הסוגים',
      dueReminders: 'תזכורות לבדיקה תקופתית',
      overdue: 'פג תוקף בדיקה',
      dueSoon: 'בקרוב לבדיקה',
      upToDate: 'מעודכן',
      torahTracker: 'מעקב 245 עמודי ספר תורה',
      inspectInStudio: 'פתח בסטודיו',
      deleteConfirm: 'מחק',
      emptyState: 'לא נמצאו פריטים בכספת. הוסף מזוזה, תפילין או ספר תורה.',
      ownerName: 'שם הבעלים / בית כנסת',
      locationLabel: 'חדר / מזהה',
      publicMezuzah: 'מזוזת רבים (פעמיים ב-50 שנה)',
      nextCheck: 'בדיקה הבאה',
      lastChecked: 'בדיקה אחרונה',
    },
    dataset: {
      title: 'מעבדת אימון Active Learning',
      subtitle: 'דגימות 64×64 מאומתות לשיפור מתמיד של מודל ה-ONNX המקומי מעל 98%',
      exportBtn: 'ייצוא חבילת אימון ONNX (ZIP)',
      exporting: 'מייצא...',
      totalSamples: 'סה"כ דגימות',
      coveredClasses: 'מחלקות מכוסות',
      targetAccuracy: 'יעד דיוק ONNX',
      balanceChart: 'איזון 28 מחלקות (א–ת + DAMAGED)',
      galleryTitle: 'גלריית דגימות 64×64 מאומתות',
      allScripts: 'כל סוגי הכתב',
      allTags: 'כל התגיות',
      emptyGallery: 'אין דגימות עדיין. אמת אותיות מתוך חלון בדיקת התינוק.',
      deleteSample: 'מחק',
    },
    billing: {
      title: 'מנויים וחבילות קרדיטים',
      subtitle: 'מסלולים לסופרים, מכוני הגהה ובעלים פרטיים',
      monthly: 'חודשי',
      annual: 'שנתי',
      save20: '20% הנחה',
      currentPlan: 'מסלול פעיל',
      upgradePlan: 'בחר מסלול',
      cancelSub: 'בטל מנוי',
      creditPacksTitle: 'חבילות קרדיטים חד-פעמיות (ללא תפוגה)',
      creditPacksSub: 'מתאים לבדיקת מזוזות הבית או הגהת ספר תורה מלא',
      buyPack: 'רכישה',
      invoicesTitle: 'היסטוריית עסקאות וחשבוניות',
      checkoutTitle: 'תשלום מאובטח',
      payProvider: 'ספק סליקה',
      completePayment: 'אשר תשלום',
      quotaGateTitle: 'מכסת הסריקות הסתיימה',
      quotaGateBody: 'ניצלת את מכסת המסלול החינמי לחודש זה. שדרג ל-Sofer Pro או רכוש חבילת קרדיטים.',
    },
    settings: {
      title: 'הגדרות וכיול מערכת',
      subtitle: 'פרופיל סופר, בחירת מודל Gemini 4, טעינת ONNX וסכמת PostgreSQL',
      profileSection: 'פרופיל סופר ותעודת הסמכה',
      fullName: 'שם מלא',
      role: 'תפקיד',
      soferLicense: 'מספר תעודת סופר / מגיה',
      defaultScript: 'כתב ברירת מחדל',
      saveProfile: 'שמור פרופיל',
      arbitratorSection: 'שלב 4 · ארביטר Gemini 4 Vision',
      arbitratorModel: 'מודל ארביטר',
      arbitratorMode: 'מצב פעולה',
      onnxSection: 'שלב 3 · מודל ONNX מקומי ($0)',
      uploadOnnx: 'טען קובץ .onnx ([1,1,64,64])',
      onnxLoaded: 'מודל ONNX פעיל',
      onnxFallback: 'מצב סריקה גיאומטרית מובנה',
      unloadOnnx: 'הסר מודל',
      dbSection: 'בסיס נתונים (IndexedDB + Supabase SQL)',
      copySql: 'העתק schema.sql',
      sqlCopied: 'הועתק',
    },
    auth: {
      signInTitle: 'התחברות למערכת',
      signUpTitle: 'יצירת חשבון',
      forgotTitle: 'איפוס סיסמה',
      email: 'דוא"ל',
      password: 'סיסמה',
      fullName: 'שם מלא',
      roleLabel: 'סוג חשבון',
      googleSignIn: 'המשך עם Google',
      submitSignIn: 'התחבר',
      submitSignUp: 'הירשם',
      submitReset: 'שלח קישור לאיפוס',
      resetSent: 'קישור לאיפוס נשלח (מצב תצוגה).',
      switchToSignUp: 'אין לך חשבון? הרשמה',
      switchToSignIn: 'יש לך כבר חשבון? התחברות',
      forgotLink: 'שכחת סיסמה?',
    },
  },

  en: {
    dir: 'ltr',
    brand: "K'tav Vault Studio",
    nav: {
      studio: 'Studio',
      vault: 'Vault',
      dataset: 'Dataset Lab',
      billing: 'Billing',
      settings: 'Settings',
    },
    topbar: {
      credits: 'Credits',
      signIn: 'Sign In',
      signOut: 'Sign Out',
      unlimited: 'Unlimited',
    },
    studio: {
      docType: 'STAM Document Type',
      scriptStyle: 'Script Tradition (כתב)',
      opticalGate: 'Stage 1 · Optical Quality Gate',
      readiness: 'Readiness Score',
      sharpness: 'Sharpness (Laplacian)',
      glare: 'Specular Glare',
      pixelDensity: 'Median Letter Height',
      overrideBlur: 'Expert Override',
      lowDensityBanner:
        'Median letter height < 55px — capture closer (5–7 lines per frame) for reliable hairline crack detection.',
      blurBlockedBanner:
        'Image sharpness is below the Halachic threshold. Recapture or toggle Expert Override to proceed.',
      thresholds: 'OpenCV / Arbitrator Calibration',
      adaptiveC: 'Adaptive Threshold (C)',
      dibukRatio: 'Dibuk Width Ratio',
      confidenceGate: 'Local ONNX Confidence Gate',
      runAnalysis: 'Run 4-Stage Halachic Audit',
      analyzing: 'Running Pipeline...',
      uploadParchment: 'Upload',
      macroCamera: 'Macro Cam',
      cameraCapture: 'Camera',
      pasteImage: 'Paste',
      loadDemo: 'Sample',
      dropHint: 'Drop JPEG, PNG, WebP photo or press Ctrl+V',
      dropActive: 'Drop parchment photo to inspect',
      loadingImage: 'Decoding & analyzing image...',
      downscaledTag: 'scaled',
      mobileTabControls: 'Controls',
      mobileTabCanvas: 'Canvas',
      mobileTabAudit: 'Audit',
      pasteFallbackHint:
        'Direct clipboard read was blocked by the browser/iframe — press Ctrl+V (or Cmd+V) to paste directly.',
      pasteEmptyHint: 'No image found in clipboard. Copy a JPEG, PNG, or WebP photo and try again.',
      nativeCameraBtn: 'Capture with Device Camera',
      dewarpMode: '4-Corner Dewarp',
      applyDewarp: 'Apply Dewarp',
      resetCorners: 'Reset',
      viewOriginal: 'Original',
      viewBinary: 'Binary Mask',
      viewSkeleton: 'Skeleton',
      splitCurtain: 'Split Curtain',
      auditDrawer: 'Halachic Audit & Diagnostics',
      totalLetters: 'Letters',
      dibukCount: 'Dibuk (דיבוק)',
      crackCount: 'Cracks (הפסק)',
      sacredAlerts: 'Sacred Names',
      chaserYeterDiff: "Chaserot v'Yeterot · RTL Alignment",
      anomaliesList: 'Detected Anomalies',
      noAnomalies: 'All letters pass Halachic inspection (כשר למהדרין).',
      physicalAuditBtn: 'Batim & Retzuot',
      certificateBtn: 'Certificate',
      saveToVaultBtn: 'Save to Vault',
      savedToVault: 'Saved to Vault',
      arbitratorProgress: 'Blind Gemini 4 Arbitrator',
      locallyVerified: 'Locally Verified',
      sentToArbitrator: 'Sent to Arbitrator',
      estCost: 'Est. Cost',
      kesidranAlertTitle: 'Critical Kesidran Alert (פסול — אין תקנה משום כסדרן)',
      sacredLockTitle: 'Sacred Divine Name Lock (זהירות — שם הקודש! אסור למחוק)',
      runOfflinePreview: 'Switch to Offline Preview',
      allLettersBtn: 'All Letters',
      allLettersTitle: 'All Letters (Right-to-Left · RTL)',
      allLettersStrip: 'Strip',
      allLettersLines: 'By Line',
      allLinesFilter: 'All',
      resetViewBtn: '100% / Reset',
      openChildTestBtn: 'Child Test',
      tapLetterHint: 'Tap any letter to zoom in',
      letterCleanStatus: 'Clean',
      letterFlaggedStatus: 'Flagged',
      overlayTagsBtn: 'Tags (#)',
      overlayBoxesBtn: 'Boxes',
      expandStrip: 'Expand',
      collapseStrip: 'Compact',
      inputSectionTitle: 'Parchment Source',
      changeSourceBtn: 'Source / Change',
      fineTuningTitle: 'Fine-Tuning Sliders',
    },
    childTest: {
      title: 'Blind Child Test (תינוק דלא חכים ולא טיפש)',
      subtitle: 'Zero-Context Isolated Single-Letter Inspector',
      isolatedNotice:
        'All neighboring letters are masked in pure white to guarantee authentic zero-context evaluation.',
      originalCrop: 'Original',
      binaryMask: 'Binary',
      skeletonView: 'Skeleton',
      localScreening: 'Stage 3 · Local Screening',
      blindArbitrator: 'Stage 4 · Blind Gemini 4 Arbitrator',
      reRunArbitrator: 'Run Arbitrator',
      passChild: 'Child Passed (כשר)',
      failChild: 'Child Failed (פסול)',
      referRabbi: 'Refer to Rabbi (שאלת רב)',
      expertLabel: 'Expert Verification (Active Learning)',
      saveActiveLearning: 'Save to Training Dataset (Active Learning)',
      confirmAndSave: 'Confirm & Save',
      close: 'Close',
    },
    verdicts: {
      mehadrin: { label: 'Kosher Mehadrin', hebrew: 'כשר למהדרין' },
      provisional_clean: {
        label: 'Provisional: Visually Clean (Needs Macro/Live Verification)',
        hebrew: 'בדיקה ראשונית — נראה כשר (טעון בדיקה מקרוב / חיה)',
      },
      bdieved: { label: "Kosher B'dieved", hebrew: 'כשר בדיעבד' },
      needs_repair: { label: 'Needs Repair', hebrew: 'טעון תיקון' },
      rabbi_review: { label: 'Rabbinic Review', hebrew: 'שאלת רב' },
      pasul: { label: 'Pasul / Invalid', hebrew: 'פסול' },
      pending: { label: 'Pending Audit', hebrew: 'ממתין לבדיקה' },
    },
    anomalies: {
      body_dibuk: { title: 'Body Dibuk (Ink Fusion)', hebrew: 'דיבוק בגוף האות' },
      tagin_contact: { title: 'Tagin-Only Crown Contact', hebrew: 'נגיעת תגין בלבד' },
      interline_proximity: { title: 'Inter-Line Proximity (Verify with Magnifier)', hebrew: 'בדיקה מקרוב (בין שורות)' },
      ink_fading: { title: 'Lighter Ink Density / Fading Check', hebrew: 'דהיית דיו' },
      hefsek_crack: { title: 'Hairline Crack / Hefsek', hebrew: 'הפסק / שבר' },
      internal_touch: { title: 'Internal Self-Touch (e.g. ה→ח)', hebrew: 'נגיעה פנימית' },
      confusable_form: { title: 'Confusable Letter Form', hebrew: 'ספק צורת האות' },
      chaser_missing: { title: 'Missing Letter (Chaser)', hebrew: 'חסר' },
      yeter_extra: { title: 'Extra Letter (Yeter)', hebrew: 'יתר' },
      tagin_missing: { title: 'Tagin Crown Check', hebrew: 'בדיקת תגין' },
      parchment_hole: { title: 'Parchment Hole (Nekev)', hebrew: 'נקב בקלף' },
    },
    vault: {
      title: 'STAM Digital Vault',
      subtitle: 'Automated 3.5-year Mezuzah reminders, Tefillin logs, and 245-column Sefer Torah audit tracking',
      addItem: 'Add STAM Item',
      searchPlaceholder: 'Search by owner, room, or type...',
      allTypes: 'All Types',
      dueReminders: 'Periodic Re-Inspection Reminders',
      overdue: 'Overdue',
      dueSoon: 'Due Soon',
      upToDate: 'Current',
      torahTracker: '245-Column Sefer Torah Audit Tracker',
      inspectInStudio: 'Open in Studio',
      deleteConfirm: 'Delete',
      emptyState: 'No STAM items found. Add your first Mezuzah, Tefillin, or Sefer Torah.',
      ownerName: 'Owner / Synagogue',
      locationLabel: 'Room / Label',
      publicMezuzah: 'Public Mezuzah (Twice in 50 Years)',
      nextCheck: 'Next Check Due',
      lastChecked: 'Last Audited',
    },
    dataset: {
      title: 'Active Learning Dataset Lab',
      subtitle: 'Expert-verified 64×64 crops structured for continuous local ONNX retraining toward 98%+ accuracy',
      exportBtn: 'Export ONNX Retraining Pack (ZIP)',
      exporting: 'Packaging...',
      totalSamples: 'Total Samples',
      coveredClasses: 'Classes Covered',
      targetAccuracy: 'Target ONNX Accuracy',
      balanceChart: '28-Class Sample Balance (א–ת + DAMAGED)',
      galleryTitle: 'Verified 64×64 Crop Gallery',
      allScripts: 'All Scripts',
      allTags: 'All Tags',
      emptyGallery: 'No samples yet. Verify a letter inside the Child Test modal to populate the lab.',
      deleteSample: 'Delete',
    },
    billing: {
      title: 'Subscriptions & Credit Packs',
      subtitle: 'Hybrid monetization for Soferim, Machon institutions, and private STAM owners',
      monthly: 'Monthly',
      annual: 'Annual',
      save20: 'Save 20%',
      currentPlan: 'Current Plan',
      upgradePlan: 'Select Plan',
      cancelSub: 'Cancel Subscription',
      creditPacksTitle: 'One-Time Credit Packs (Never Expire)',
      creditPacksSub: 'Flexible hybrid scan credits for home Mezuzah checks or full Sefer Torah column audits',
      buyPack: 'Purchase Pack',
      invoicesTitle: 'Invoices & Transaction History',
      checkoutTitle: 'Secure Checkout',
      payProvider: 'Payment Gateway Adapter',
      completePayment: 'Confirm Payment',
      quotaGateTitle: 'Monthly Scan Quota Reached',
      quotaGateBody: 'You have reached your Starter tier limit. Upgrade to Sofer Pro or add a never-expiring credit pack.',
    },
    settings: {
      title: 'Settings & Engine Calibration',
      subtitle: 'Sofer profile, Gemini 4 Arbitrator model, local ONNX runtime, and PostgreSQL blueprint',
      profileSection: 'Sofer Profile & Certification Stamp',
      fullName: 'Full Name',
      role: 'Role',
      soferLicense: 'Sofer License / Stamp ID',
      defaultScript: 'Default Script Tradition',
      saveProfile: 'Save Profile',
      arbitratorSection: 'Stage 4 · Gemini 4 Vision Arbitrator',
      arbitratorModel: 'Arbitrator Model',
      arbitratorMode: 'Execution Mode',
      onnxSection: 'Stage 3 · Local ONNX Model ($0)',
      uploadOnnx: 'Load Local .onnx Model ([1,1,64,64])',
      onnxLoaded: 'Active ONNX Model',
      onnxFallback: 'Built-in Geometric + Structural Screener',
      unloadOnnx: 'Unload Model',
      dbSection: 'Database Persistence (IndexedDB Preview + Supabase SQL)',
      copySql: 'Copy schema.sql',
      sqlCopied: 'Copied',
    },
    auth: {
      signInTitle: 'Sign In to K\'tav Vault',
      signUpTitle: 'Create Your Account',
      forgotTitle: 'Reset Password',
      email: 'Email Address',
      password: 'Password',
      fullName: 'Full Name',
      roleLabel: 'Account Role',
      googleSignIn: 'Continue with Google',
      submitSignIn: 'Sign In',
      submitSignUp: 'Create Account',
      submitReset: 'Send Reset Link',
      resetSent: 'Password reset instructions sent (Preview Mode).',
      switchToSignUp: 'Need an account? Sign Up',
      switchToSignIn: 'Already have an account? Sign In',
      forgotLink: 'Forgot password?',
    },
  },
};
