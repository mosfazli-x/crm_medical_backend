/**
 * ICD-10 reference subset shipped with the clinic.
 *
 * Scope is deliberately gynaecology / obstetrics / breast plus the common
 * comorbidities seen in this practice. Codes follow the WHO ICD-10 tabular
 * list; Persian titles use the terminology used in Iranian clinical records.
 *
 * `ensureDefaults()` upserts these on boot, so the catalogue can be extended
 * with additional rows without touching this file.
 */

export interface IcdSeedEntry {
  code: string
  title: string
  titleFa: string
  chapter: string
  category: string
}

export const ICD10_SEED: IcdSeedEntry[] = [
  /* ─── Infectious & parasitic (A/B) ─── */
  { code: 'A56.0', title: 'Chlamydial infection of lower genitourinary tract', titleFa: 'عفونت کلامیدیایی دستگاه تناسلی تحتانی', chapter: 'Certain infectious and parasitic diseases', category: 'infectious' },
  { code: 'A56.1', title: 'Chlamydial infection of pelvic peritoneum and other genitourinary organs', titleFa: 'عفونت کلامیدیایی صفاق لگن', chapter: 'Certain infectious and parasitic diseases', category: 'infectious' },
  { code: 'A59.0', title: 'Trichomoniasis of urogenital sites', titleFa: 'تریکومونیازیس دستگاه ادراری-تناسلی', chapter: 'Certain infectious and parasitic diseases', category: 'infectious' },
  { code: 'A60.0', title: 'Herpesviral infection of genital tract and genitourinary tract', titleFa: 'عفونت هرپس دستگاه تناسلی', chapter: 'Certain infectious and parasitic diseases', category: 'infectious' },
  { code: 'A60.9', title: 'Anogenital herpesviral infection, unspecified', titleFa: 'عفونت هرپسی آنوژنیتال، نامشخص', chapter: 'Certain infectious and parasitic diseases', category: 'infectious' },
  { code: 'B37.3', title: 'Candidiasis of vulva and vagina', titleFa: 'کاندیدیازیس فرج و واژن', chapter: 'Certain infectious and parasitic diseases', category: 'infectious' },
  { code: 'B37.4', title: 'Candidiasis of other urogenital sites', titleFa: 'کاندیدیازیس سایر نواحی ادراری-تناسلی', chapter: 'Certain infectious and parasitic diseases', category: 'infectious' },
  { code: 'B97.7', title: 'Papillomavirus as the cause of diseases classified elsewhere', titleFa: 'ویروس پاپیلومای انسانی به عنوان عامل بیماری', chapter: 'Certain infectious and parasitic diseases', category: 'infectious' },
  { code: 'B16.9', title: 'Acute hepatitis B without delta-agent and without hepatic coma', titleFa: 'هپاتیت حاد B بدون کما', chapter: 'Certain infectious and parasitic diseases', category: 'infectious' },

  /* ─── Neoplasms (C/D) ─── */
  { code: 'C53.0', title: 'Malignant neoplasm of endocervix', titleFa: 'نئوپلاسم بدخیم اندوسرویکس', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'C53.9', title: 'Malignant neoplasm of cervix uteri, unspecified', titleFa: 'نئوپلاسم بدخیم دهانه رحم، نامشخص', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'C54.1', title: 'Malignant neoplasm of endometrium', titleFa: 'نئوپلاسم بدخیم آندومتر', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'C55', title: 'Malignant neoplasm of uterus, part unspecified', titleFa: 'نئوپلاسم بدخیم رحم، ناحیه نامشخص', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'C56', title: 'Malignant neoplasm of ovary', titleFa: 'نئوپلاسم بدخیم تخمدان', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'C57.0', title: 'Malignant neoplasm of fallopian tube', titleFa: 'نئوپلاسم بدخیم لوله رحمی', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'C50.9', title: 'Malignant neoplasm of breast, unspecified', titleFa: 'نئوپلاسم بدخیم پستان، نامشخص', chapter: 'Neoplasms', category: 'breast' },
  { code: 'D25.0', title: 'Submucous leiomyoma of uterus', titleFa: 'فیبروم زیرمخاطی رحم', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'D25.1', title: 'Intramural leiomyoma of uterus', titleFa: 'فیبروم داخل جداری رحم', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'D25.2', title: 'Subserosal leiomyoma of uterus', titleFa: 'فیبروم زیرسروزی رحم', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'D25.9', title: 'Leiomyoma of uterus, unspecified', titleFa: 'فیبروم رحم، نامشخص', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'D26.0', title: 'Other benign neoplasm of cervix uteri', titleFa: 'نئوپلاسم خوش‌خیم دیگر دهانه رحم', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'D27', title: 'Benign neoplasm of ovary', titleFa: 'نئوپلاسم خوش‌خیم تخمدان', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'D28.2', title: 'Benign neoplasm of uterine tubes and ligaments', titleFa: 'نئوپلاسم خوش‌خیم لوله‌ها و رباط‌های رحم', chapter: 'Neoplasms', category: 'gynecology' },
  { code: 'D39.1', title: 'Neoplasm of uncertain behaviour of ovary', titleFa: 'نئوپلاسم با رفتار نامشخص تخمدان', chapter: 'Neoplasms', category: 'gynecology' },

  /* ─── Endocrine & metabolic (E) ─── */
  { code: 'E03.9', title: 'Hypothyroidism, unspecified', titleFa: 'کم‌کاری تیروئید، نامشخص', chapter: 'Endocrine, nutritional and metabolic diseases', category: 'endocrine' },
  { code: 'E05.9', title: 'Thyrotoxicosis, unspecified', titleFa: 'پرکاری تیروئید، نامشخص', chapter: 'Endocrine, nutritional and metabolic diseases', category: 'endocrine' },
  { code: 'E11.9', title: 'Type 2 diabetes mellitus without complications', titleFa: 'دیابت نوع ۲ بدون عارضه', chapter: 'Endocrine, nutritional and metabolic diseases', category: 'endocrine' },
  { code: 'E28.2', title: 'Polycystic ovarian syndrome', titleFa: 'سندرم تخمدان پلی‌کیستیک', chapter: 'Endocrine, nutritional and metabolic diseases', category: 'gynecology' },
  { code: 'E28.3', title: 'Primary ovarian failure', titleFa: 'نارسایی اولیه تخمدان', chapter: 'Endocrine, nutritional and metabolic diseases', category: 'gynecology' },
  { code: 'E28.8', title: 'Other ovarian dysfunction', titleFa: 'سایر اختلالات عملکرد تخمدان', chapter: 'Endocrine, nutritional and metabolic diseases', category: 'gynecology' },
  { code: 'E66.9', title: 'Obesity, unspecified', titleFa: 'چاقی، نامشخص', chapter: 'Endocrine, nutritional and metabolic diseases', category: 'endocrine' },
  { code: 'E78.5', title: 'Hyperlipidaemia, unspecified', titleFa: 'افزایش چربی خون، نامشخص', chapter: 'Endocrine, nutritional and metabolic diseases', category: 'endocrine' },

  /* ─── Mental & behavioural (F) ─── */
  { code: 'F41.1', title: 'Generalized anxiety disorder', titleFa: 'اختلال اضطراب فراگیر', chapter: 'Mental and behavioural disorders', category: 'other' },
  { code: 'F53.0', title: 'Mild mental and behavioural disorders associated with the puerperium', titleFa: 'اختلال خفیف روانی مرتبط با دوره پس از زایمان', chapter: 'Mental and behavioural disorders', category: 'obstetrics' },
  { code: 'F53.9', title: 'Puerperal mental disorder, unspecified', titleFa: 'اختلال روانی پس از زایمان، نامشخص', chapter: 'Mental and behavioural disorders', category: 'obstetrics' },

  /* ─── Blood (D50-D89) ─── */
  { code: 'D50.0', title: 'Iron deficiency anaemia secondary to blood loss (chronic)', titleFa: 'کم‌خونی فقر آهن ثانویه به خون‌ریزی مزمن', chapter: 'Diseases of the blood', category: 'other' },
  { code: 'D50.9', title: 'Iron deficiency anaemia, unspecified', titleFa: 'کم‌خونی فقر آهن، نامشخص', chapter: 'Diseases of the blood', category: 'other' },

  /* ─── Circulatory (I) ─── */
  { code: 'I10', title: 'Essential (primary) hypertension', titleFa: 'فشار خون بالای اولیه', chapter: 'Diseases of the circulatory system', category: 'other' },
  { code: 'I26.9', title: 'Pulmonary embolism without mention of acute cor pulmonale', titleFa: 'آمبولی ریوی بدون کور پولمونال حاد', chapter: 'Diseases of the circulatory system', category: 'other' },
  { code: 'I80.2', title: 'Phlebitis and thrombophlebitis of other deep vessels of lower extremities', titleFa: 'ترومبوفلبیت عروق عمقی اندام تحتانی', chapter: 'Diseases of the circulatory system', category: 'other' },

  /* ─── Genitourinary — urinary (N30-N39) ─── */
  { code: 'N30.0', title: 'Acute cystitis', titleFa: 'سیستیت حاد', chapter: 'Diseases of the genitourinary system', category: 'urology' },
  { code: 'N30.1', title: 'Interstitial cystitis (chronic)', titleFa: 'سیستیت بینابینی مزمن', chapter: 'Diseases of the genitourinary system', category: 'urology' },
  { code: 'N39.0', title: 'Urinary tract infection, site not specified', titleFa: 'عفونت دستگاه ادراری، محل نامشخص', chapter: 'Diseases of the genitourinary system', category: 'urology' },
  { code: 'N39.3', title: 'Stress incontinence', titleFa: 'بی‌اختیاری ادرار فشاری', chapter: 'Diseases of the genitourinary system', category: 'urology' },
  { code: 'N39.41', title: 'Urge incontinence', titleFa: 'بی‌اختیاری ادرار فوری', chapter: 'Diseases of the genitourinary system', category: 'urology' },
  { code: 'N39.46', title: 'Mixed incontinence', titleFa: 'بی‌اختیاری ادرار مختلط', chapter: 'Diseases of the genitourinary system', category: 'urology' },

  /* ─── Breast (N60-N64) ─── */
  { code: 'N60.0', title: 'Solitary cyst of breast', titleFa: 'کیست منفرد پستان', chapter: 'Diseases of the genitourinary system', category: 'breast' },
  { code: 'N60.1', title: 'Diffuse cystic mastopathy', titleFa: 'ماستوپاتی کیستیک منتشر', chapter: 'Diseases of the genitourinary system', category: 'breast' },
  { code: 'N60.2', title: 'Fibroadenosis of breast', titleFa: 'فیبروآدنوز پستان', chapter: 'Diseases of the genitourinary system', category: 'breast' },
  { code: 'N60.9', title: 'Benign mammary dysplasia, unspecified', titleFa: 'دیسپلازی خوش‌خیم پستان، نامشخص', chapter: 'Diseases of the genitourinary system', category: 'breast' },
  { code: 'N61', title: 'Inflammatory disorders of breast', titleFa: 'اختلالات التهابی پستان', chapter: 'Diseases of the genitourinary system', category: 'breast' },
  { code: 'N63', title: 'Unspecified lump in breast', titleFa: 'توده نامشخص در پستان', chapter: 'Diseases of the genitourinary system', category: 'breast' },
  { code: 'N64.4', title: 'Mastodynia', titleFa: 'درد پستان', chapter: 'Diseases of the genitourinary system', category: 'breast' },
  { code: 'N64.5', title: 'Other signs and symptoms in breast', titleFa: 'سایر علائم و نشانه‌های پستان', chapter: 'Diseases of the genitourinary system', category: 'breast' },

  /* ─── Female pelvic organs — inflammatory (N70-N77) ─── */
  { code: 'N70.0', title: 'Acute salpingitis and oophoritis', titleFa: 'سالپنژیت و اوفوریت حاد', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N70.1', title: 'Chronic salpingitis and oophoritis', titleFa: 'سالپنژیت و اوفوریت مزمن', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N71.0', title: 'Acute inflammatory disease of uterus', titleFa: 'بیماری التهابی حاد رحم', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N72', title: 'Inflammatory disease of cervix uteri', titleFa: 'بیماری التهابی دهانه رحم', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N73.0', title: 'Acute parametritis and pelvic cellulitis', titleFa: 'پارامتریت حاد و سلولیت لگن', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N73.9', title: 'Female pelvic inflammatory disease, unspecified', titleFa: 'بیماری التهابی لگن، نامشخص', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N76.0', title: 'Acute vaginitis', titleFa: 'واژینیت حاد', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N76.1', title: 'Subacute and chronic vaginitis', titleFa: 'واژینیت تحت حاد و مزمن', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N76.2', title: 'Acute vulvitis', titleFa: 'ولوویت حاد', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N77.1', title: 'Vaginitis, vulvitis and vulvovaginitis in infectious diseases', titleFa: 'واژینیت و ولوواژینیت در بیماری‌های عفونی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },

  /* ─── Endometriosis & prolapse (N80-N82) ─── */
  { code: 'N80.0', title: 'Endometriosis of uterus (adenomyosis)', titleFa: 'اندومتریوز رحم (آدنومیوز)', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N80.1', title: 'Endometriosis of ovary', titleFa: 'اندومتریوز تخمدان', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N80.2', title: 'Endometriosis of fallopian tube', titleFa: 'اندومتریوز لوله رحمی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N80.3', title: 'Endometriosis of pelvic peritoneum', titleFa: 'اندومتریوز صفاق لگن', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N80.9', title: 'Endometriosis, unspecified', titleFa: 'اندومتریوز، نامشخص', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N81.1', title: 'Cystocele', titleFa: 'سیستوسل', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N81.2', title: 'Incomplete uterovaginal prolapse', titleFa: 'پرولاپس ناقص رحم و واژن', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N81.3', title: 'Complete uterovaginal prolapse', titleFa: 'پرولاپس کامل رحم و واژن', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N81.6', title: 'Rectocele', titleFa: 'رکتوسل', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N82.0', title: 'Vesicovaginal fistula', titleFa: 'فیستول وزیکوواژینال', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },

  /* ─── Ovarian cysts, polyps, hyperplasia (N83-N85) ─── */
  { code: 'N83.0', title: 'Follicular cyst of ovary', titleFa: 'کیست فولیکولی تخمدان', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N83.1', title: 'Corpus luteum cyst', titleFa: 'کیست جسم زرد', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N83.2', title: 'Other and unspecified ovarian cysts', titleFa: 'سایر کیست‌های تخمدان', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N83.5', title: 'Torsion of ovary, ovarian pedicle and fallopian tube', titleFa: 'تورشن تخمدان و لوله رحمی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N84.0', title: 'Polyp of corpus uteri', titleFa: 'پولیپ جسم رحم', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N84.1', title: 'Polyp of cervix uteri', titleFa: 'پولیپ دهانه رحم', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N85.0', title: 'Endometrial glandular hyperplasia', titleFa: 'هیپرپلازی غددی آندومتر', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N85.1', title: 'Endometrial adenomatous hyperplasia', titleFa: 'هیپرپلازی آدنوماتوز آندومتر', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N85.6', title: 'Intrauterine synechiae', titleFa: 'چسبندگی داخل رحمی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },

  /* ─── Cervix / vagina / vulva (N86-N90) ─── */
  { code: 'N86', title: 'Erosion and ectropion of cervix uteri', titleFa: 'اروژن و اکتروپیون دهانه رحم', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N87.0', title: 'Mild cervical dysplasia (CIN I)', titleFa: 'دیسپلازی خفیف دهانه رحم (CIN I)', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N87.1', title: 'Moderate cervical dysplasia (CIN II)', titleFa: 'دیسپلازی متوسط دهانه رحم (CIN II)', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N87.2', title: 'Severe cervical dysplasia, not elsewhere classified (CIN III)', titleFa: 'دیسپلازی شدید دهانه رحم (CIN III)', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N88.4', title: 'Hypertrophic elongation of cervix uteri', titleFa: 'کشیدگی هیپرتروفیک دهانه رحم', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N89.0', title: 'Mild vaginal dysplasia', titleFa: 'دیسپلازی خفیف واژن', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N89.8', title: 'Other noninflammatory disorders of vagina', titleFa: 'سایر اختلالات غیرالتهابی واژن', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N90.4', title: 'Leukoplakia of vulva', titleFa: 'لوکوپلاکی فرج', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N90.6', title: 'Hypertrophy of vulva', titleFa: 'هیپرتروفی فرج', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },

  /* ─── Menstrual disorders (N91-N94) ─── */
  { code: 'N91.0', title: 'Primary amenorrhoea', titleFa: 'آمنوره اولیه', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N91.1', title: 'Secondary amenorrhoea', titleFa: 'آمنوره ثانویه', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N91.2', title: 'Amenorrhoea, unspecified', titleFa: 'آمنوره، نامشخص', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N91.3', title: 'Primary oligomenorrhoea', titleFa: 'الیگومنوره اولیه', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N91.4', title: 'Secondary oligomenorrhoea', titleFa: 'الیگومنوره ثانویه', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N92.0', title: 'Excessive and frequent menstruation with regular cycle', titleFa: 'قاعدگی شدید و مکرر با سیکل منظم', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N92.1', title: 'Excessive and frequent menstruation with irregular cycle', titleFa: 'قاعدگی شدید و مکرر با سیکل نامنظم', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N92.4', title: 'Excessive bleeding in the premenopausal period', titleFa: 'خون‌ریزی شدید در دوره پیش از یائسگی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N92.6', title: 'Irregular menstruation, unspecified', titleFa: 'قاعدگی نامنظم، نامشخص', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N93.0', title: 'Postcoital and contact bleeding', titleFa: 'خون‌ریزی پس از مقاربت', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N93.8', title: 'Other specified abnormal uterine and vaginal bleeding', titleFa: 'سایر خون‌ریزی‌های غیرطبیعی رحمی و واژینال', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N93.9', title: 'Abnormal uterine and vaginal bleeding, unspecified', titleFa: 'خون‌ریزی غیرطبیعی رحمی و واژینال، نامشخص', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N94.0', title: 'Mittelschmerz', titleFa: 'درد میان‌دوره قاعدگی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N94.4', title: 'Primary dysmenorrhoea', titleFa: 'دیسمنوره اولیه', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N94.5', title: 'Secondary dysmenorrhoea', titleFa: 'دیسمنوره ثانویه', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N94.6', title: 'Dysmenorrhoea, unspecified', titleFa: 'دیسمنوره، نامشخص', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N94.8', title: 'Other specified conditions associated with female genital organs', titleFa: 'سایر شرایط مرتبط با اندام‌های تناسلی زنانه', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },

  /* ─── Menopause (N95) ─── */
  { code: 'N95.0', title: 'Postmenopausal bleeding', titleFa: 'خون‌ریزی پس از یائسگی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N95.1', title: 'Menopausal and female climacteric states', titleFa: 'حالات یائسگی و کلیماکتریک', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N95.2', title: 'Postmenopausal atrophic vaginitis', titleFa: 'واژینیت آتروفیک پس از یائسگی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N95.8', title: 'Other specified menopausal disorders', titleFa: 'سایر اختلالات یائسگی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },

  /* ─── Fertility (N96-N98) ─── */
  { code: 'N96', title: 'Habitual aborter', titleFa: 'سقط مکرر', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N97.0', title: 'Female infertility associated with anovulation', titleFa: 'ناباروری زنانه مرتبط با عدم تخمک‌گذاری', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N97.1', title: 'Female infertility of tubal origin', titleFa: 'ناباروری زنانه با منشأ لوله‌ای', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N97.2', title: 'Female infertility of uterine origin', titleFa: 'ناباروری زنانه با منشأ رحمی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N97.9', title: 'Female infertility, unspecified', titleFa: 'ناباروری زنانه، نامشخص', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },
  { code: 'N98.0', title: 'Infection associated with artificial insemination', titleFa: 'عفونت مرتبط با تلقیح مصنوعی', chapter: 'Diseases of the genitourinary system', category: 'gynecology' },

  /* ─── Pregnancy — ectopic & abortion (O00-O08) ─── */
  { code: 'O00.1', title: 'Tubal pregnancy', titleFa: 'حاملگی لوله‌ای', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O00.9', title: 'Ectopic pregnancy, unspecified', titleFa: 'حاملگی خارج رحمی، نامشخص', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O01.9', title: 'Hydatidiform mole, unspecified', titleFa: 'مول هیداتیفرم، نامشخص', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O03.9', title: 'Complete or unspecified spontaneous abortion without complication', titleFa: 'سقط خودبه‌خودی کامل یا نامشخص بدون عارضه', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O05.9', title: 'Other abortion, unspecified, without complication', titleFa: 'سقط دیگر، نامشخص، بدون عارضه', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },

  /* ─── Pregnancy — hypertension & maternal care (O10-O29) ─── */
  { code: 'O10.0', title: 'Pre-existing essential hypertension complicating pregnancy', titleFa: 'فشار خون بالای اولیه قبلی همراه با حاملگی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O13', title: 'Gestational hypertension without significant proteinuria', titleFa: 'فشار خون حاملگی بدون پروتئینوری قابل توجه', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O14.0', title: 'Moderate pre-eclampsia', titleFa: 'پره‌اکلامپسی متوسط', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O14.1', title: 'Severe pre-eclampsia', titleFa: 'پره‌اکلامپسی شدید', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O15.0', title: 'Eclampsia in pregnancy', titleFa: 'اکلامپسی در حاملگی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O16', title: 'Unspecified maternal hypertension', titleFa: 'فشار خون بالای مادر، نامشخص', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O20.0', title: 'Threatened abortion', titleFa: 'تهدید به سقط', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O21.0', title: 'Mild hyperemesis gravidarum', titleFa: 'ویار شدید حاملگی خفیف', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O21.1', title: 'Hyperemesis gravidarum with metabolic disturbance', titleFa: 'ویار شدید حاملگی با اختلال متابولیک', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O23.4', title: 'Unspecified infection of urinary tract in pregnancy', titleFa: 'عفونت نامشخص دستگاه ادراری در حاملگی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O24.4', title: 'Diabetes mellitus arising in pregnancy', titleFa: 'دیابت بارداری', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O25', title: 'Malnutrition in pregnancy', titleFa: 'سوءتغذیه در حاملگی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O26.2', title: 'Pregnancy care of habitual aborter', titleFa: 'مراقبت حاملگی در سقط مکرر', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O26.8', title: 'Other specified pregnancy-related conditions', titleFa: 'سایر شرایط مرتبط با حاملگی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },

  /* ─── Fetal & labour complications (O30-O75) ─── */
  { code: 'O30.0', title: 'Twin pregnancy', titleFa: 'حاملگی دوقلویی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O32.1', title: 'Maternal care for breech presentation', titleFa: 'مراقبت مادر برای نمایش بریچ', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O34.2', title: 'Maternal care due to uterine scar from previous surgery', titleFa: 'مراقبت مادر به دلیل اسکار رحمی از جراحی قبلی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O36.5', title: 'Maternal care for poor fetal growth', titleFa: 'مراقبت مادر برای رشد نامناسب جنین', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O40', title: 'Polyhydramnios', titleFa: 'پلی‌هیدرامنیوس', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O41.0', title: 'Oligohydramnios', titleFa: 'الیگوهیدرامنیوس', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O42.0', title: 'Premature rupture of membranes, onset of labour within 24 hours', titleFa: 'پارگی زودرس پرده‌ها با شروع زایمان در ۲۴ ساعت', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O42.9', title: 'Premature rupture of membranes, unspecified', titleFa: 'پارگی زودرس پرده‌ها، نامشخص', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O44.1', title: 'Placenta praevia with haemorrhage', titleFa: 'جفت سرراهی همراه با خون‌ریزی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O45.9', title: 'Premature separation of placenta, unspecified', titleFa: 'کنده شدن زودرس جفت، نامشخص', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O47.0', title: 'False labour before 37 completed weeks of gestation', titleFa: 'زایمان کاذب پیش از هفته ۳۷', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O60.0', title: 'Preterm labour without delivery', titleFa: 'زایمان زودرس بدون تولد', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O62.2', title: 'Other uterine inertia', titleFa: 'سایر اختلالات انقباض رحم', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O63.0', title: 'Prolonged first stage of labour', titleFa: 'طول کشیدن مرحله اول زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O68.0', title: 'Labour and delivery complicated by fetal heart rate anomaly', titleFa: 'زایمان همراه با اختلال ضربان قلب جنین', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O70.0', title: 'First degree perineal laceration during delivery', titleFa: 'پارگی درجه یک پرینه در زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O70.1', title: 'Second degree perineal laceration during delivery', titleFa: 'پارگی درجه دو پرینه در زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O71.0', title: 'Rupture of uterus before onset of labour', titleFa: 'پارگی رحم پیش از شروع زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O72.0', title: 'Third-stage haemorrhage', titleFa: 'خون‌ریزی مرحله سوم زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O72.1', title: 'Other immediate postpartum haemorrhage', titleFa: 'سایر خون‌ریزی‌های فوری پس از زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },

  /* ─── Delivery & puerperium (O80-O92) ─── */
  { code: 'O80.0', title: 'Spontaneous vertex delivery', titleFa: 'زایمان خودبه‌خودی با نمایش سر', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O82.0', title: 'Delivery by elective caesarean section', titleFa: 'زایمان با سزارین انتخابی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O82.1', title: 'Delivery by emergency caesarean section', titleFa: 'زایمان با سزارین اورژانسی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O85', title: 'Puerperal sepsis', titleFa: 'سپسیس پس از زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O86.0', title: 'Infection of obstetric surgical wound', titleFa: 'عفونت زخم جراحی زایمانی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O86.4', title: 'Pyrexia of unknown origin following delivery', titleFa: 'تب با منشأ نامشخص پس از زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O87.1', title: 'Deep phlebothrombosis in the puerperium', titleFa: 'ترومبوز عمقی وریدی در دوره پس از زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O90.0', title: 'Disruption of caesarean section wound', titleFa: 'باز شدن زخم سزارین', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O90.4', title: 'Postpartum acute renal failure', titleFa: 'نارسایی حاد کلیه پس از زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O91.0', title: 'Infection of nipple associated with childbirth', titleFa: 'عفونت نوک پستان مرتبط با زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O91.2', title: 'Nonpurulent mastitis associated with childbirth', titleFa: 'ماستیت غیرچرکی مرتبط با زایمان', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O92.5', title: 'Suppressed lactation', titleFa: 'کاهش یا قطع شیردهی', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },
  { code: 'O92.6', title: 'Galactorrhoea', titleFa: 'شیردهی غیرطبیعی (گالاکتوره)', chapter: 'Pregnancy, childbirth and the puerperium', category: 'obstetrics' },

  /* ─── Symptoms & signs (R) ─── */
  { code: 'R10.2', title: 'Pelvic and perineal pain', titleFa: 'درد لگن و پرینه', chapter: 'Symptoms, signs and abnormal findings', category: 'other' },
  { code: 'R10.3', title: 'Pain localised to other parts of lower abdomen', titleFa: 'درد در سایر نواحی تحتانی شکم', chapter: 'Symptoms, signs and abnormal findings', category: 'other' },
  { code: 'R51', title: 'Headache', titleFa: 'سردرد', chapter: 'Symptoms, signs and abnormal findings', category: 'other' },
  { code: 'R53', title: 'Malaise and fatigue', titleFa: 'کسالت و خستگی', chapter: 'Symptoms, signs and abnormal findings', category: 'other' },
  { code: 'R87.6', title: 'Abnormal cytological findings in specimens from female genital organs', titleFa: 'یافته سیتولوژیک غیرطبیعی در نمونه‌های تناسلی زنانه', chapter: 'Symptoms, signs and abnormal findings', category: 'gynecology' },

  /* ─── Factors influencing health (Z) ─── */
  { code: 'Z01.4', title: 'Gynaecological examination (general) (routine)', titleFa: 'معاینه زنان (عمومی/روتین)', chapter: 'Factors influencing health status', category: 'gynecology' },
  { code: 'Z30.0', title: 'General counselling and advice on contraception', titleFa: 'مشاوره عمومی و توصیه درباره پیشگیری از بارداری', chapter: 'Factors influencing health status', category: 'gynecology' },
  { code: 'Z30.1', title: 'Insertion of intrauterine contraceptive device', titleFa: 'جایگذاری آی‌یو‌دی', chapter: 'Factors influencing health status', category: 'gynecology' },
  { code: 'Z30.2', title: 'Sterilisation', titleFa: 'عقیم‌سازی', chapter: 'Factors influencing health status', category: 'gynecology' },
  { code: 'Z30.4', title: 'Surveillance of contraceptive drugs', titleFa: 'پایش داروهای پیشگیری از بارداری', chapter: 'Factors influencing health status', category: 'gynecology' },
  { code: 'Z31.4', title: 'Procreative investigation and testing', titleFa: 'بررسی و آزمایش‌های باروری', chapter: 'Factors influencing health status', category: 'gynecology' },
  { code: 'Z32.1', title: 'Pregnancy confirmed', titleFa: 'حاملگی تأیید شده', chapter: 'Factors influencing health status', category: 'obstetrics' },
  { code: 'Z34.0', title: 'Supervision of normal first pregnancy', titleFa: 'مراقبت حاملگی اول طبیعی', chapter: 'Factors influencing health status', category: 'obstetrics' },
  { code: 'Z34.9', title: 'Supervision of normal pregnancy, unspecified', titleFa: 'مراقبت حاملگی طبیعی، نامشخص', chapter: 'Factors influencing health status', category: 'obstetrics' },
  { code: 'Z39.0', title: 'Care and examination immediately after delivery', titleFa: 'مراقبت و معاینه بلافاصله پس از زایمان', chapter: 'Factors influencing health status', category: 'obstetrics' },
  { code: 'Z39.1', title: 'Care and examination of lactating mother', titleFa: 'مراقبت و معاینه مادر شیرده', chapter: 'Factors influencing health status', category: 'obstetrics' },
  { code: 'Z76.0', title: 'Encounter for issue of repeat prescription', titleFa: 'مراجعه برای صدور نسخه تکراری', chapter: 'Factors influencing health status', category: 'other' },
]
