/**
 * Persian/English lay terms and abbreviations mapped to canonical catalogue
 * search phrases, never to ICD codes. The catalogue service still has to find
 * an active `icd_codes` row for every suggestion. Category hints only nudge
 * ranking among matching rows.
 */

export interface IcdAliasHint {
  triggers: string[]
  expandTo: string[]
  categoryHint?: string
}

export const ICD_ALIAS_HINTS: IcdAliasHint[] = [
  // Diabetes / endocrine / metabolic
  {
    triggers: ['gdm', 'gestational diabetes', 'diabetes in pregnancy', 'diabetes during pregnancy', 'دیابت بارداری', 'دیابت حاملگی', 'دیابت دوران بارداری'],
    expandTo: ['diabetes mellitus arising in pregnancy', 'gestational diabetes'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['diabetes', 'dm', 'دیابت', 'مرض قند', 'قند خون بالا'],
    expandTo: ['diabetes mellitus'],
  },
  {
    triggers: ['type 2 diabetes', 't2dm', 'dm2', 'دیابت نوع 2', 'دیابت نوع دو', 'دیابت تیپ 2'],
    expandTo: ['type 2 diabetes mellitus without complications'],
    categoryHint: 'endocrine',
  },
  {
    triggers: ['hypothyroidism', 'underactive thyroid', 'کم کاری تیروئید', 'تیروئید کم کار', 'هیپوتیروئیدی', 'هیپوتیروئیدیسم'],
    expandTo: ['hypothyroidism'],
    categoryHint: 'endocrine',
  },
  {
    triggers: ['hyperthyroidism', 'overactive thyroid', 'پرکاری تیروئید', 'تیروئید پرکار', 'هیپرتیروئیدی', 'تیروتوکسیکوز'],
    expandTo: ['thyrotoxicosis'],
    categoryHint: 'endocrine',
  },
  {
    triggers: ['obesity', 'چاقی', 'اضافه وزن شدید'],
    expandTo: ['obesity'],
    categoryHint: 'endocrine',
  },
  {
    triggers: ['hyperlipidemia', 'hyperlipidaemia', 'high cholesterol', 'dyslipidemia', 'چربی خون', 'چربی خون بالا', 'افزایش چربی خون', 'هایپرلیپیدمی'],
    expandTo: ['hyperlipidaemia'],
    categoryHint: 'endocrine',
  },
  {
    triggers: ['anemia', 'anaemia', 'کم خونی', 'آنمی'],
    expandTo: ['iron deficiency anaemia'],
  },
  {
    triggers: ['iron deficiency anemia', 'iron deficiency anaemia', 'کم خونی فقر آهن', 'فقر آهن'],
    expandTo: ['iron deficiency anaemia'],
  },
  {
    triggers: ['pcos', 'polycystic ovary', 'polycystic ovarian', 'polycystic ovary syndrome', 'تنبلی تخمدان', 'تخمدان پلی کیستیک', 'سندرم تخمدان پلی کیستیک', 'سندرم پلی کیستیک تخمدان'],
    expandTo: ['polycystic ovarian syndrome', 'polycystic ovary'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['ovarian failure', 'primary ovarian insufficiency', 'نارسایی تخمدان', 'نارسایی زودرس تخمدان', 'یائسگی زودرس'],
    expandTo: ['primary ovarian failure', 'ovarian dysfunction'],
    categoryHint: 'gynecology',
  },

  // Gynecology — benign, menstrual, fertility
  {
    triggers: ['fibroid', 'fibroids', 'uterine fibroid', 'uterine fibroids', 'myoma', 'leiomyoma', 'فیبروم', 'میوم', 'فیبروم رحم', 'میوم رحم', 'لیومیوم'],
    expandTo: ['leiomyoma of uterus'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['endometriosis', 'اندومتریوز', 'اندومتریوزیس', 'آندومتریوز'],
    expandTo: ['endometriosis'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['adenomyosis', 'آدنومیوز', 'اندومیوز', 'آندومیوز'],
    expandTo: ['endometriosis of uterus adenomyosis', 'adenomyosis'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['ovarian cyst', 'ovarian cysts', 'adnexal cyst', 'کیست تخمدان', 'کیست آدنکس'],
    expandTo: ['ovarian cysts', 'cyst of ovary'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['follicular cyst', 'کیست فولیکولی'],
    expandTo: ['follicular cyst of ovary'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['corpus luteum cyst', 'کیست جسم زرد'],
    expandTo: ['corpus luteum cyst'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['ovarian torsion', 'torsion of ovary', 'پیچ خوردگی تخمدان', 'تورشن تخمدان', 'پیچش تخمدان'],
    expandTo: ['torsion of ovary'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['pid', 'pelvic inflammatory disease', 'بیماری التهابی لگن', 'عفونت لگن', 'عفونت التهابی لگن'],
    expandTo: ['pelvic inflammatory disease'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['aub', 'abnormal uterine bleeding', 'abnormal vaginal bleeding', 'heavy periods', 'heavy menstrual bleeding', 'خونریزی غیرطبیعی رحم', 'خونریزی غیرطبیعی رحمی', 'خونریزی رحمی غیرطبیعی', 'خونریزی غیر طبیعی رحم', 'منوراژی', 'menorrhagia', 'خونریزی شدید قاعدگی', 'پریود شدید', 'قاعدگی شدید'],
    expandTo: ['abnormal uterine and vaginal bleeding', 'excessive and frequent menstruation', 'excessive bleeding in the premenopausal period'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['irregular period', 'irregular periods', 'irregular menstruation', 'irregular periods bleeding', 'قاعدگی نامنظم', 'پریود نامنظم', 'نامنظمی قاعدگی', 'بینظمی قاعدگی'],
    expandTo: ['irregular menstruation'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['dysmenorrhea', 'dysmenorrhoea', 'painful periods', 'painful period', 'قاعدگی دردناک', 'پریود دردناک', 'درد قاعدگی', 'دیسمنوره', 'درد پریود'],
    expandTo: ['dysmenorrhoea'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['amenorrhea', 'amenorrhoea', 'no periods', 'missed periods', 'آمنوره', 'قطع قاعدگی', 'قطع شدن قاعدگی', 'عدم قاعدگی'],
    expandTo: ['amenorrhoea'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['oligomenorrhea', 'oligomenorrhoea', 'الیگومنوره', 'قاعدگی کم و نامنظم', 'کم شدن قاعدگی'],
    expandTo: ['oligomenorrhoea'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['postmenopausal bleeding', 'خونریزی پس از یائسگی', 'خونریزی بعد از یائسگی', 'لکه بینی پس از یائسگی'],
    expandTo: ['postmenopausal bleeding'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['postcoital bleeding', 'contact bleeding', 'bleeding after sex', 'خونریزی پس از مقاربت', 'خونریزی بعد از رابطه', 'خونریزی حین رابطه'],
    expandTo: ['postcoital and contact bleeding'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['menopause', 'menopausal', 'یائسگی', 'حالات یائسگی'],
    expandTo: ['menopausal and female climacteric states', 'menopausal disorders'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['hot flashes', 'hot flushes', 'گرگرفتگی', 'گرگرفتگی ها', 'گر گرفتگی'],
    expandTo: ['menopausal and female climacteric states'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['infertility', 'female infertility', 'ناباروری', 'نازایی', 'ناباروری زنانه'],
    expandTo: ['female infertility'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['anovulatory infertility', 'infertility anovulation', 'ناباروری با عدم تخمک گذاری', 'ناباروری تخمک گذاری', 'عدم تخمک گذاری'],
    expandTo: ['female infertility associated with anovulation', 'anovulation'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['tubal infertility', 'tubal factor infertility', 'ناباروری لوله ای', 'ناباروری با منشا لوله ای'],
    expandTo: ['female infertility of tubal origin'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['uterine infertility', 'uterine factor infertility', 'ناباروری رحمی', 'ناباروری با منشا رحمی'],
    expandTo: ['female infertility of uterine origin'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['recurrent miscarriage', 'recurrent pregnancy loss', 'recurrent abortion', 'سقط مکرر', 'سقط های مکرر', 'سقط مکرر خودبه خودی'],
    expandTo: ['habitual aborter', 'pregnancy care of habitual aborter'],
  },
  {
    triggers: ['cervical dysplasia', 'cervical intraepithelial neoplasia', 'دیسپلازی دهانه رحم', 'دیسپلازی سرویکس'],
    expandTo: ['cervical dysplasia'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['cin 1', 'cin1', 'cin i', 'mild dysplasia', 'دیسپلازی خفیف دهانه رحم'],
    expandTo: ['mild cervical dysplasia'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['cin 2', 'cin2', 'cin ii', 'moderate dysplasia', 'دیسپلازی متوسط دهانه رحم'],
    expandTo: ['moderate cervical dysplasia'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['cin 3', 'cin3', 'cin iii', 'severe dysplasia', 'دیسپلازی شدید دهانه رحم'],
    expandTo: ['severe cervical dysplasia'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['cervical erosion', 'cervical ectropion', 'اروژن دهانه رحم', 'اکتروپیون دهانه رحم', 'اریوژن سرویکس'],
    expandTo: ['erosion and ectropion of cervix'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['endometrial hyperplasia', 'هیپرپلازی آندومتر', 'هیپرپلازی اندومتر', 'هیپرپلازی رحم', 'ضخیم شدن آندومتر'],
    expandTo: ['endometrial hyperplasia'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['endometrial polyp', 'uterine polyp', 'پولیپ آندومتر', 'پولیپ جسم رحم', 'پولیپ رحم'],
    expandTo: ['polyp of corpus uteri'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['cervical polyp', 'پولیپ دهانه رحم', 'پولیپ سرویکس'],
    expandTo: ['polyp of cervix uteri'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['intrauterine adhesions', 'asherman syndrome', 'asherman', 'چسبندگی داخل رحمی', 'چسبندگی رحم', 'سندرم آشرمن'],
    expandTo: ['intrauterine synechiae'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['uterine prolapse', 'pelvic organ prolapse', 'prolapse', 'افتادگی رحم', 'پرولاپس رحم', 'افتادگی اعضای لگن', 'پرولاپس'],
    expandTo: ['prolapse'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['cystocele', 'سیستوسل', 'افتادگی مثانه'],
    expandTo: ['cystocele'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['rectocele', 'رکتوسل', 'افتادگی رکتوم'],
    expandTo: ['rectocele'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['vesicovaginal fistula', 'فیستول وزیکوواژینال', 'فیستول مثانه و واژن', 'فیستول مثانه'],
    expandTo: ['vesicovaginal fistula'],
    categoryHint: 'gynecology',
  },

  // Infections / urology / breast
  {
    triggers: ['uti', 'urinary tract infection', 'bladder infection', 'عفونت ادراری', 'عفونت دستگاه ادراری', 'عفونت مجاری ادراری', 'عفونت مثانه'],
    expandTo: ['urinary tract infection', 'infection of urinary tract'],
    categoryHint: 'urology',
  },
  {
    triggers: ['cystitis', 'سیستیت', 'التهاب مثانه'],
    expandTo: ['cystitis'],
    categoryHint: 'urology',
  },
  {
    triggers: ['interstitial cystitis', 'bladder pain syndrome', 'سیستیت بینابینی', 'سندرم درد مثانه'],
    expandTo: ['interstitial cystitis'],
    categoryHint: 'urology',
  },
  {
    triggers: ['urinary incontinence', 'بی اختیاری ادرار', 'بی اختیاری ادراری'],
    expandTo: ['incontinence'],
    categoryHint: 'urology',
  },
  {
    triggers: ['stress incontinence', 'بی اختیاری فشاری', 'بی اختیاری ادرار فشاری'],
    expandTo: ['stress incontinence'],
    categoryHint: 'urology',
  },
  {
    triggers: ['urge incontinence', 'بی اختیاری فوری', 'بی اختیاری ادرار فوری'],
    expandTo: ['urge incontinence'],
    categoryHint: 'urology',
  },
  {
    triggers: ['mixed incontinence', 'بی اختیاری مختلط', 'بی اختیاری ادرار مختلط'],
    expandTo: ['mixed incontinence'],
    categoryHint: 'urology',
  },
  {
    triggers: ['dysuria', 'burning urination', 'burning with urination', 'سوزش ادرار', 'سوزش هنگام ادرار', 'سوزش موقع ادرار'],
    expandTo: ['urinary tract infection'],
    categoryHint: 'urology',
  },
  {
    triggers: ['vaginitis', 'واژینیت', 'التهاب واژن'],
    expandTo: ['vaginitis'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['candida', 'vaginal candidiasis', 'yeast infection', 'fungal infection vagina', 'عفونت قارچی واژن', 'برفک واژن', 'کاندیدیازیس واژن', 'کاندیدا'],
    expandTo: ['candidiasis of vulva and vagina'],
    categoryHint: 'infectious',
  },
  {
    triggers: ['trichomoniasis', 'trichomonas', 'تریکومونیازیس', 'تریکوموناس'],
    expandTo: ['trichomoniasis of urogenital sites'],
    categoryHint: 'infectious',
  },
  {
    triggers: ['chlamydia', 'chlamydial infection', 'کلامیدیا', 'عفونت کلامیدیایی', 'کلامیدیازیس'],
    expandTo: ['chlamydial infection'],
    categoryHint: 'infectious',
  },
  {
    triggers: ['genital herpes', 'herpes genitalis', 'هرپس تناسلی', 'تبخال تناسلی', 'عفونت هرپس تناسلی'],
    expandTo: ['herpesviral infection of genital tract', 'anogenital herpesviral infection'],
    categoryHint: 'infectious',
  },
  {
    triggers: ['hpv', 'human papillomavirus', 'papillomavirus', 'ویروس پاپیلومای انسانی', 'پاپیلوما ویروس', 'اچ پی وی'],
    expandTo: ['papillomavirus'],
    categoryHint: 'infectious',
  },
  {
    triggers: ['breast cyst', 'cyst in breast', 'کیست پستان', 'کیست سینه'],
    expandTo: ['solitary cyst of breast'],
    categoryHint: 'breast',
  },
  {
    triggers: ['fibrocystic breast', 'fibrocystic changes', 'fibrocystic breast disease', 'ماستوپاتی فیبروکیستیک', 'فیبروکیستیک پستان', 'تغییرات فیبروکیستیک پستان', 'ماستوپاتی کیستیک'],
    expandTo: ['fibroadenosis of breast', 'cystic mastopathy', 'benign mammary dysplasia'],
    categoryHint: 'breast',
  },
  {
    triggers: ['breast lump', 'lump in breast', 'breast mass', 'توده پستان', 'توده سینه', 'غده در پستان', 'توده در سینه'],
    expandTo: ['lump in breast', 'neoplasm of breast'],
    categoryHint: 'breast',
  },
  {
    triggers: ['mastitis', 'breast infection', 'ماستیت', 'التهاب پستان', 'عفونت پستان'],
    expandTo: ['mastitis', 'inflammatory disorders of breast'],
    categoryHint: 'breast',
  },
  {
    triggers: ['mastalgia', 'mastodynia', 'breast pain', 'breast tenderness', 'درد پستان', 'درد سینه', 'ماستالژی', 'حساسیت پستان'],
    expandTo: ['mastodynia'],
    categoryHint: 'breast',
  },
  {
    triggers: ['nipple infection', 'عفونت نوک پستان', 'عفونت نوك پستان'],
    expandTo: ['infection of nipple'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['galactorrhea', 'galactorrhoea', 'شیردهی غیرطبیعی', 'گالاکتوره', 'ترشح شیر از پستان', 'ترشح شیر'],
    expandTo: ['galactorrhoea'],
    categoryHint: 'obstetrics',
  },

  // Obstetrics
  {
    triggers: ['preeclampsia', 'pre eclampsia', 'preclampsia', 'پره اکلامپسی', 'پری اکلامپسی', 'پره‌اکلامپسی', 'مسمومیت بارداری', 'مسمومیت حاملگی'],
    expandTo: ['pre-eclampsia'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['gestational hypertension', 'pregnancy induced hypertension', 'فشار خون بارداری', 'فشار خون حاملگی', 'پرفشاری خون بارداری', 'فشار خون دوران بارداری'],
    expandTo: ['gestational hypertension', 'hypertension complicating pregnancy', 'maternal hypertension'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['eclampsia', 'اکلامپسی', 'تشنج بارداری'],
    expandTo: ['eclampsia in pregnancy'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['hyperemesis', 'hyperemesis gravidarum', 'severe morning sickness', 'ویار شدید', 'ویار حاملگی', 'ویار بارداری', 'استفراغ شدید بارداری', 'تهوع و استفراغ شدید بارداری'],
    expandTo: ['hyperemesis gravidarum'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['morning sickness', 'nausea and vomiting of pregnancy', 'تهوع و استفراغ بارداری', 'تهوع بارداری', 'ویار'],
    expandTo: ['hyperemesis gravidarum'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['miscarriage', 'spontaneous abortion', 'abortion', 'سقط', 'سقط جنین', 'سقط خودبه خودی', 'سقط خود به خودی'],
    expandTo: ['spontaneous abortion', 'abortion'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['threatened miscarriage', 'threatened abortion', 'تهدید به سقط', 'تهدید سقط', 'خطر سقط'],
    expandTo: ['threatened abortion'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['ectopic pregnancy', 'ectopic', 'tubal pregnancy', 'حاملگی خارج رحمی', 'حاملگی خارج از رحم', 'حاملگی لوله ای', 'بارداری خارج رحمی', 'حاملگی نابجا'],
    expandTo: ['ectopic pregnancy', 'tubal pregnancy'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['molar pregnancy', 'hydatidiform mole', 'molar', 'مول', 'مول هیداتیفرم', 'بچه خوره', 'حاملگی مولار'],
    expandTo: ['hydatidiform mole'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['prom', 'pprom', 'premature rupture of membranes', 'rupture of membranes', 'پارگی کیسه آب', 'پارگی پرده ها', 'پارگی زودرس پرده ها', 'پارگی زودرس کیسه آب', 'پارگی پرده'],
    expandTo: ['premature rupture of membranes'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['placenta previa', 'placenta praevia', 'جفت سرراهی', 'پلاسنتا پرویا', 'جفت پایین'],
    expandTo: ['placenta praevia'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['placental abruption', 'abruptio placentae', 'abruption', 'کنده شدن جفت', 'کنده شدن زودرس جفت', 'دکولمان', 'دکولمنت', 'جفت کندگی'],
    expandTo: ['premature separation of placenta'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['preterm labor', 'preterm labour', 'premature labor', 'premature labour', 'زایمان زودرس', 'درد زایمان زودرس', 'انقباضات زودرس'],
    expandTo: ['preterm labour'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['postpartum hemorrhage', 'postpartum haemorrhage', 'pph', 'خونریزی پس از زایمان', 'خونریزی بعد از زایمان', 'هموراژ پس از زایمان'],
    expandTo: ['postpartum haemorrhage'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['puerperal sepsis', 'postpartum sepsis', 'sepsis after delivery', 'سپسیس پس از زایمان', 'سپسیس بعد از زایمان', 'عفونت شدید پس از زایمان'],
    expandTo: ['puerperal sepsis'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['postpartum fever', 'puerperal fever', 'fever after delivery', 'تب پس از زایمان', 'تب بعد از زایمان', 'تب نفاسی'],
    expandTo: ['pyrexia of unknown origin following delivery'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['cesarean wound infection', 'c section wound infection', 'cs wound infection', 'عفونت زخم سزارین', 'عفونت محل سزارین'],
    expandTo: ['infection of obstetric surgical wound'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['cesarean wound disruption', 'c section wound dehiscence', 'باز شدن زخم سزارین', 'دیهیسنس زخم سزارین', 'دِهیسنس زخم سزارین'],
    expandTo: ['disruption of caesarean section wound'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['postpartum depression', 'postnatal depression', 'افسردگی پس از زایمان', 'افسردگی بعد از زایمان', 'دپرسیون پس از زایمان'],
    expandTo: ['puerperal mental disorder', 'mental and behavioural disorders associated with the puerperium'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['pregnancy confirmed', 'confirmed pregnancy', 'positive pregnancy test', 'حاملگی تایید شده', 'بارداری تایید شده', 'تست بارداری مثبت'],
    expandTo: ['pregnancy confirmed'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['normal pregnancy', 'uncomplicated pregnancy', 'حاملگی طبیعی', 'بارداری طبیعی', 'مراقبت حاملگی طبیعی'],
    expandTo: ['supervision of normal pregnancy'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['postnatal care', 'postpartum care', 'مراقبت پس از زایمان', 'مراقبت بعد از زایمان', 'ویزیت پس از زایمان'],
    expandTo: ['care and examination immediately after delivery'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['lactating mother', 'breastfeeding care', 'مراقبت مادر شیرده', 'شیردهی'],
    expandTo: ['care and examination of lactating mother'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['twin pregnancy', 'twins', 'حاملگی دوقلویی', 'بارداری دوقلو', 'دوقلویی'],
    expandTo: ['twin pregnancy'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['breech', 'breech presentation', 'نمایش بریچ', 'بریچ', 'حالت بریچ'],
    expandTo: ['breech presentation'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['polyhydramnios', 'پلی هیدرامنیوس', 'افزایش مایع آمنیوتیک'],
    expandTo: ['polyhydramnios'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['oligohydramnios', 'الیگوهیدرامنیوس', 'کاهش مایع آمنیوتیک'],
    expandTo: ['oligohydramnios'],
    categoryHint: 'obstetrics',
  },
  {
    triggers: ['fetal growth restriction', 'poor fetal growth', 'محدودیت رشد جنین', 'رشد نامناسب جنین', 'عقب ماندگی رشد جنین'],
    expandTo: ['poor fetal growth'],
    categoryHint: 'obstetrics',
  },

  // General / other
  {
    triggers: ['headache', 'سردرد'],
    expandTo: ['headache'],
  },
  {
    triggers: ['fatigue', 'malaise', 'خستگی', 'کسالت', 'ضعف و خستگی'],
    expandTo: ['malaise and fatigue'],
  },
  {
    triggers: ['anxiety', 'generalized anxiety', 'generalized anxiety disorder', 'اضطراب', 'اختلال اضطراب فراگیر', 'اضطراب فراگیر'],
    expandTo: ['generalized anxiety disorder'],
  },
  {
    triggers: ['hypertension', 'high blood pressure', 'htn', 'فشار خون بالا', 'پرفشاری خون', 'هایپرتنشن'],
    expandTo: ['hypertension', 'essential hypertension'],
  },
  {
    triggers: ['anemia in pregnancy', 'کم خونی در بارداری'],
    expandTo: ['iron deficiency anaemia'],
  },
  {
    triggers: ['pelvic pain', 'lower abdominal pain', 'lower belly pain', 'درد لگن', 'درد زیر شکم', 'درد زیر دل', 'درد تحتانی شکم'],
    expandTo: ['pelvic and perineal pain', 'pain localised to other parts of lower abdomen'],
  },
  {
    triggers: ['contraception counseling', 'contraceptive counseling', 'مشاوره پیشگیری از بارداری', 'مشاوره تنظیم خانواده'],
    expandTo: ['counselling and advice on contraception'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['iud insertion', 'coil insertion', 'جایگذاری آی یو دی', 'جایگذاری IUD', 'آی یو دی'],
    expandTo: ['insertion of intrauterine contraceptive device'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['sterilization', 'tubal ligation', 'tubectomy', 'عقیم سازی', 'بستن لوله های رحمی', 'بستن لوله ها', 'توبکتومی'],
    expandTo: ['sterilisation'],
    categoryHint: 'gynecology',
  },
  {
    triggers: ['abnormal pap smear', 'abnormal cervical cytology', 'پاپ اسمیر غیرطبیعی', 'یافته سیتولوژی غیرطبیعی', 'سیتولوژی غیرطبیعی'],
    expandTo: ['abnormal cytological findings'],
    categoryHint: 'gynecology',
  },
]
