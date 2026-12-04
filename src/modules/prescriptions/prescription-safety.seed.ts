/**
 * Curated drug-safety reference shipped with the clinic.
 *
 * `DRUG_INTERACTIONS` is a deliberately small, high-signal list of pairs that
 * matter in gynaecology / obstetrics / primary care — not a full interaction
 * compendium. Every pair is stored with normalised lower-case generic names so
 * lookups can compare in both directions.
 *
 * `DRUG_ALIASES` maps the way prescriptions are actually written in this
 * clinic (English generic, Persian transliteration, common Iranian brands) onto
 * the canonical generic name used above. Without it, an alert would never fire
 * for a prescription typed in Persian.
 */

export interface DrugInteractionSeed {
  drugA: string
  drugB: string
  severity: 'minor' | 'moderate' | 'major' | 'contraindicated'
  description: string
  recommendation?: string
}

export interface DrugAliasSeed {
  alias: string
  generic: string
}

export const DRUG_INTERACTIONS: DrugInteractionSeed[] = [
  /* ── Anticoagulants ── */
  { drugA: 'warfarin', drugB: 'metronidazole', severity: 'major', description: 'مترونیدازول متابولیسم وارفارین را مهار کرده و INR را به‌شدت بالا می‌برد.', recommendation: 'پایش INR و کاهش دوز وارفارین؛ در صورت امکان داروی جایگزین انتخاب شود.' },
  { drugA: 'warfarin', drugB: 'fluconazole', severity: 'major', description: 'فلوکونازول سطح وارفارین را افزایش داده و خطر خون‌ریزی را بالا می‌برد.', recommendation: 'پایش دقیق INR یا انتخاب داروی ضدقارچ جایگزین.' },
  { drugA: 'warfarin', drugB: 'aspirin', severity: 'major', description: 'افزایش هم‌افزاینده خطر خون‌ریزی گوارشی.', recommendation: 'در صورت نیاز به ضدپلاکت، دوز پایین آسپرین با پایش دقیق.' },
  { drugA: 'warfarin', drugB: 'ibuprofen', severity: 'major', description: 'NSAID خطر خون‌ریزی گوارشی و اثر ضدپلاکتی را افزایش می‌دهد.', recommendation: 'استفاده از استامینوفن به‌جای NSAID.' },
  { drugA: 'warfarin', drugB: 'diclofenac', severity: 'major', description: 'NSAID خطر خون‌ریزی را افزایش می‌دهد.', recommendation: 'جایگزینی با استامینوفن.' },
  { drugA: 'warfarin', drugB: 'ciprofloxacin', severity: 'major', description: 'سیپروفلوکساسین اثر وارفارین را تشدید می‌کند.', recommendation: 'پایش INR در طول درمان آنتی‌بیوتیکی.' },
  { drugA: 'warfarin', drugB: 'erythromycin', severity: 'major', description: 'اریترومایسین سطح وارفارین را افزایش می‌دهد.', recommendation: 'پایش INR.' },
  { drugA: 'warfarin', drugB: 'tamoxifen', severity: 'major', description: 'تاموکسیفن اثر ضدانعقادی وارفارین را تشدید می‌کند.', recommendation: 'پایش مکرر INR.' },
  { drugA: 'warfarin', drugB: 'levothyroxine', severity: 'moderate', description: 'لووتیروکسین حساسیت به وارفارین را افزایش می‌دهد.', recommendation: 'پایش INR هنگام شروع یا تغییر دوز لووتیروکسین.' },
  { drugA: 'heparin', drugB: 'aspirin', severity: 'major', description: 'افزایش هم‌افزاینده خطر خون‌ریزی.', recommendation: 'پایش شمارش پلاکت و علائم خون‌ریزی.' },
  { drugA: 'enoxaparin', drugB: 'aspirin', severity: 'major', description: 'افزایش خطر خون‌ریزی.', recommendation: 'ارزیابی نسبت خطر به فایده.' },
  { drugA: 'enoxaparin', drugB: 'ibuprofen', severity: 'major', description: 'NSAID خطر خون‌ریزی را با هپارین کم‌وزن مولکولی افزایش می‌دهد.', recommendation: 'پرهیز از NSAID.' },

  /* ── Methotrexate ── */
  { drugA: 'methotrexate', drugB: 'ibuprofen', severity: 'major', description: 'NSAID دفع متوترکسات را کاهش داده و سمیت را افزایش می‌دهد.', recommendation: 'پرهیز از NSAID؛ استفاده از استامینوفن.' },
  { drugA: 'methotrexate', drugB: 'aspirin', severity: 'major', description: 'آسپرین دفع متوترکسات را کاهش می‌دهد.', recommendation: 'پرهیز از آسپرین با دوز ضدالتهابی.' },
  { drugA: 'methotrexate', drugB: 'trimethoprim', severity: 'contraindicated', description: 'افزایش شدید سمیت مغز استخوان (آنتاگونیسم فولات).', recommendation: 'ترکیب ممنوع است.' },
  { drugA: 'methotrexate', drugB: 'cotrimoxazole', severity: 'contraindicated', description: 'افزایش شدید سمیت مغز استخوان.', recommendation: 'ترکیب ممنوع است.' },
  { drugA: 'methotrexate', drugB: 'amoxicillin', severity: 'moderate', description: 'ممکن است دفع متوترکسات را کاهش دهد.', recommendation: 'پایش CBC و عملکرد کلیه.' },

  /* ── Hormonal contraception ── */
  { drugA: 'ethinylestradiol', drugB: 'rifampin', severity: 'major', description: 'ریفامپین متابولیسم استروژن را تسریع کرده و اثر ضدبارداری را از بین می‌برد.', recommendation: 'استفاده از روش ضدبارداری غیرهورمونی.' },
  { drugA: 'ethinylestradiol', drugB: 'carbamazepine', severity: 'major', description: 'کاهش اثر ضدبارداری قرص‌های ترکیبی.', recommendation: 'روش جایگزین یا روش دوگانه.' },
  { drugA: 'ethinylestradiol', drugB: 'phenytoin', severity: 'major', description: 'کاهش اثر ضدبارداری.', recommendation: 'روش جایگزین.' },
  { drugA: 'ethinylestradiol', drugB: 'lamotrigine', severity: 'moderate', description: 'قرص ضدبارداری سطح لاموتریژین را کاهش می‌دهد و خطر تشنج را بالا می‌برد.', recommendation: 'پایش تشنج و تنظیم دوز لاموتریژین.' },
  { drugA: 'ethinylestradiol', drugB: 'modafinil', severity: 'moderate', description: 'احتمال کاهش اثر ضدبارداری.', recommendation: 'روش دوگانه.' },

  /* ── Retinoids ── */
  { drugA: 'isotretinoin', drugB: 'tetracycline', severity: 'contraindicated', description: 'خطر بالای افزایش فشار داخل جمجمه (سودوتومور سربری).', recommendation: 'ترکیب ممنوع است.' },
  { drugA: 'isotretinoin', drugB: 'doxycycline', severity: 'contraindicated', description: 'خطر افزایش فشار داخل جمجمه.', recommendation: 'ترکیب ممنوع است.' },
  { drugA: 'isotretinoin', drugB: 'vitamin a', severity: 'major', description: 'سمیت هم‌افزاینده ویتامین A.', recommendation: 'پرهیز از مکمل ویتامین A.' },

  /* ── Statins & macrolides / azoles ── */
  { drugA: 'simvastatin', drugB: 'clarithromycin', severity: 'contraindicated', description: 'خطر بالای رابدومیولیز.', recommendation: 'قطع موقت استاتین یا انتخاب آنتی‌بیوتیک دیگر.' },
  { drugA: 'simvastatin', drugB: 'erythromycin', severity: 'major', description: 'افزایش سطح استاتین و خطر میوپاتی.', recommendation: 'قطع موقت استاتین.' },
  { drugA: 'simvastatin', drugB: 'fluconazole', severity: 'major', description: 'افزایش سطح استاتین.', recommendation: 'پایش درد عضلانی و CK.' },
  { drugA: 'atorvastatin', drugB: 'clarithromycin', severity: 'major', description: 'افزایش سطح آتورواستاتین و خطر میوپاتی.', recommendation: 'محدود کردن دوز یا قطع موقت.' },

  /* ── QT prolongation / serotonergic ── */
  { drugA: 'ondansetron', drugB: 'citalopram', severity: 'major', description: 'افزایش هم‌افزاینده فاصله QT.', recommendation: 'پایش ECG یا انتخاب ضدتهوع جایگزین.' },
  { drugA: 'ondansetron', drugB: 'escitalopram', severity: 'major', description: 'افزایش هم‌افزاینده فاصله QT.', recommendation: 'پایش ECG.' },
  { drugA: 'tramadol', drugB: 'sertraline', severity: 'major', description: 'خطر سندرم سروتونین و کاهش آستانه تشنج.', recommendation: 'پایش علائم سروتونین؛ کاهش دوز.' },
  { drugA: 'tramadol', drugB: 'fluoxetine', severity: 'major', description: 'خطر سندرم سروتونین.', recommendation: 'پایش علائم.' },
  { drugA: 'tramadol', drugB: 'paroxetine', severity: 'major', description: 'خطر سندرم سروتونین.', recommendation: 'پایش علائم.' },

  /* ── Tamoxifen ── */
  { drugA: 'tamoxifen', drugB: 'fluoxetine', severity: 'major', description: 'فلوکستین با مهار CYP2D6 اثر تاموکسیفن را کاهش می‌دهد.', recommendation: 'انتخاب ونلافاکسین یا سیتالوپرام.' },
  { drugA: 'tamoxifen', drugB: 'paroxetine', severity: 'major', description: 'پاروکستین اثر تاموکسیفن را کاهش می‌دهد.', recommendation: 'داروی ضدافسردگی جایگزین.' },

  /* ── ACE inhibitors / potassium ── */
  { drugA: 'lisinopril', drugB: 'spironolactone', severity: 'major', description: 'خطر هیپرکالمی شدید.', recommendation: 'پایش پتاسیم و عملکرد کلیه.' },
  { drugA: 'enalapril', drugB: 'spironolactone', severity: 'major', description: 'خطر هیپرکالمی شدید.', recommendation: 'پایش پتاسیم.' },
  { drugA: 'lisinopril', drugB: 'potassium chloride', severity: 'major', description: 'خطر هیپرکالمی.', recommendation: 'پرهیز از مکمل پتاسیم بدون پایش.' },

  /* ── Absorption interactions ── */
  { drugA: 'levothyroxine', drugB: 'calcium carbonate', severity: 'moderate', description: 'کلسیم جذب لووتیروکسین را کاهش می‌دهد.', recommendation: 'فاصله حداقل ۴ ساعت بین مصرف.' },
  { drugA: 'levothyroxine', drugB: 'ferrous sulfate', severity: 'moderate', description: 'آهن جذب لووتیروکسین را کاهش می‌دهد.', recommendation: 'فاصله حداقل ۴ ساعت.' },
  { drugA: 'levothyroxine', drugB: 'omeprazole', severity: 'moderate', description: 'کاهش جذب لووتیروکسین.', recommendation: 'پایش TSH.' },
  { drugA: 'tetracycline', drugB: 'ferrous sulfate', severity: 'moderate', description: 'آهن جذب تتراسایکلین را کاهش می‌دهد.', recommendation: 'فاصله ۲ تا ۳ ساعت.' },
  { drugA: 'tetracycline', drugB: 'calcium carbonate', severity: 'moderate', description: 'کلسیم جذب تتراسایکلین را کاهش می‌دهد.', recommendation: 'فاصله ۲ تا ۳ ساعت.' },
  { drugA: 'ciprofloxacin', drugB: 'tizanidine', severity: 'contraindicated', description: 'افزایش شدید سطح تیزانیدین و افت فشار خون.', recommendation: 'ترکیب ممنوع است.' },

  /* ── Metronidazole / disulfiram ── */
  { drugA: 'metronidazole', drugB: 'disulfiram', severity: 'major', description: 'خطر روان‌پریشی و کنفوزیون.', recommendation: 'پرهیز از مصرف هم‌زمان.' },

  /* ── NSAID combinations ── */
  { drugA: 'ibuprofen', drugB: 'aspirin', severity: 'major', description: 'ایبوپروفن اثر ضدپلاکتی آسپرین با دوز پایین را مختل می‌کند.', recommendation: 'مصرف آسپرین ۲ ساعت قبل از ایبوپروفن یا پرهیز.' },
  { drugA: 'naproxen', drugB: 'aspirin', severity: 'moderate', description: 'افزایش خطر خون‌ریزی گوارشی.', recommendation: 'پرهیز از مصرف هم‌زمان.' },
  { drugA: 'diclofenac', drugB: 'aspirin', severity: 'moderate', description: 'افزایش خطر خون‌ریزی گوارشی.', recommendation: 'پرهیز از مصرف هم‌زمان.' },

  /* ── Pregnancy-relevant ── */
  { drugA: 'misoprostol', drugB: 'oxytocin', severity: 'major', description: 'افزایش خطر پارگی رحم.', recommendation: 'فاصله زمانی و پایش انقباضات.' },
  { drugA: 'methyldopa', drugB: 'ferrous sulfate', severity: 'minor', description: 'کاهش جذب متیل‌دوپا.', recommendation: 'فاصله مصرف.' },
]

export const DRUG_ALIASES: DrugAliasSeed[] = [
  /* Anticoagulants */
  { alias: 'وارفارین', generic: 'warfarin' },
  { alias: 'وارفارين', generic: 'warfarin' },
  { alias: 'کومادین', generic: 'warfarin' },
  { alias: 'هپارین', generic: 'heparin' },
  { alias: 'انوکساپارین', generic: 'enoxaparin' },
  { alias: 'کلسکسان', generic: 'enoxaparin' },

  /* Analgesics / NSAIDs */
  { alias: 'آسپرین', generic: 'aspirin' },
  { alias: 'اسید استیل سالیسیلیک', generic: 'aspirin' },
  { alias: 'ایبوپروفن', generic: 'ibuprofen' },
  { alias: 'بروفن', generic: 'ibuprofen' },
  { alias: 'دیکلوفناک', generic: 'diclofenac' },
  { alias: 'ژلوفن', generic: 'diclofenac' },
  { alias: 'ناپروکسن', generic: 'naproxen' },
  { alias: 'استامینوفن', generic: 'acetaminophen' },
  { alias: 'ترامادول', generic: 'tramadol' },

  /* Antibiotics */
  { alias: 'مترونیدازول', generic: 'metronidazole' },
  { alias: 'فلاژیل', generic: 'metronidazole' },
  { alias: 'سیپروفلوکساسین', generic: 'ciprofloxacin' },
  { alias: 'اریترومایسین', generic: 'erythromycin' },
  { alias: 'کلاریترومایسین', generic: 'clarithromycin' },
  { alias: 'آموکسی‌سیلین', generic: 'amoxicillin' },
  { alias: 'کوآموکسی‌کلاو', generic: 'amoxicillin' },
  { alias: 'تتراسایکلین', generic: 'tetracycline' },
  { alias: 'داکسی‌سایکلین', generic: 'doxycycline' },
  { alias: 'تری‌متوپریم', generic: 'trimethoprim' },
  { alias: 'کوتریماکسازول', generic: 'cotrimoxazole' },
  { alias: 'سولفامتوکسازول', generic: 'cotrimoxazole' },
  { alias: 'ریفامپین', generic: 'rifampin' },

  /* Antifungals */
  { alias: 'فلوکونازول', generic: 'fluconazole' },
  { alias: 'دیفلوکان', generic: 'fluconazole' },

  /* Hormones & contraception */
  { alias: 'اتینیل استرادیول', generic: 'ethinylestradiol' },
  { alias: 'ال‌دی', generic: 'ethinylestradiol' },
  { alias: 'قرص ضدبارداری', generic: 'ethinylestradiol' },
  { alias: 'لووتیروکسین', generic: 'levothyroxine' },
  { alias: 'لووتیروکسین سدیم', generic: 'levothyroxine' },
  { alias: 'تاموکسیفن', generic: 'tamoxifen' },
  { alias: 'لاموتریژین', generic: 'lamotrigine' },
  { alias: 'کاربامازپین', generic: 'carbamazepine' },
  { alias: 'فنی‌توئین', generic: 'phenytoin' },

  /* Retinoids & dermatology */
  { alias: 'ایزوترتینوئین', generic: 'isotretinoin' },
  { alias: 'روآکوتان', generic: 'isotretinoin' },
  { alias: 'ویتامین آ', generic: 'vitamin a' },

  /* Statins */
  { alias: 'سیمواستاتین', generic: 'simvastatin' },
  { alias: 'آتورواستاتین', generic: 'atorvastatin' },

  /* Psychiatry */
  { alias: 'سرترالین', generic: 'sertraline' },
  { alias: 'فلوکستین', generic: 'fluoxetine' },
  { alias: 'پاروکستین', generic: 'paroxetine' },
  { alias: 'سیتالوپرام', generic: 'citalopram' },
  { alias: 'اس‌سیتالوپرام', generic: 'escitalopram' },

  /* Antiemetics */
  { alias: 'اندانسترون', generic: 'ondansetron' },
  { alias: 'اُندانسترون', generic: 'ondansetron' },

  /* Cardiovascular / diuretics */
  { alias: 'لیزینوپریل', generic: 'lisinopril' },
  { alias: 'انالاپریل', generic: 'enalapril' },
  { alias: 'اسپیرونولاکتون', generic: 'spironolactone' },
  { alias: 'آلدکتون', generic: 'spironolactone' },
  { alias: 'کلرید پتاسیم', generic: 'potassium chloride' },
  { alias: 'متیل‌دوپا', generic: 'methyldopa' },

  /* GI & supplements */
  { alias: 'امپرازول', generic: 'omeprazole' },
  { alias: 'کلسیم کربنات', generic: 'calcium carbonate' },
  { alias: 'سولفات آهن', generic: 'ferrous sulfate' },
  { alias: 'فروس سولفات', generic: 'ferrous sulfate' },

  /* Others */
  { alias: 'متوترکسات', generic: 'methotrexate' },
  { alias: 'دیسولفیرام', generic: 'disulfiram' },
  { alias: 'تیزانیدین', generic: 'tizanidine' },
  { alias: 'مودافینیل', generic: 'modafinil' },
  { alias: 'میزوپروستول', generic: 'misoprostol' },
  { alias: 'اکسیتوسین', generic: 'oxytocin' },
  { alias: 'سایتروکور', generic: 'misoprostol' },
]
