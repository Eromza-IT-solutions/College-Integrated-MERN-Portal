// Department photos sourced from the official college website.
// These are used only when a department record does not already provide
// its own photo or image, so English (101) keeps its curated images.

const HOD = {
  102: "https://abedainamdarcollege.org.in/assets/images/photos/5ce5b00ecd40700c9145f981a14b94f6.png",
  103: "https://abedainamdarcollege.org.in/assets/images/photos/shafiya_0022.jpg",
  104: "https://abedainamdarcollege.org.in/assets/images/photos/Anjali_Photo_Phd_(2)_-_Anjali_Kedari.JPG",
  105: "https://abedainamdarcollege.org.in/assets/images/photos/myphoto11.jpg",
  107: "https://abedainamdarcollege.org.in/assets/images/photos/my_photo3.jpg",
  108: "https://abedainamdarcollege.org.in/assets/images/photos/Azmat_(1).jpg",
  109: "https://abedainamdarcollege.org.in/assets/images/photos/tad.jpg",
  110: "https://abedainamdarcollege.org.in/assets/images/photos/Head_Photo.jpg",
  201: "https://abedainamdarcollege.org.in/assets/images/photos/dr__Shaila_Bootwala_-_shaila_bootwala.jpg",
  203: "https://abedainamdarcollege.org.in/assets/images/photos/alifiya.jpg",
  204: "https://abedainamdarcollege.org.in/assets/images/photos/shirin.jpg",
  301: "https://abedainamdarcollege.org.in/assets/images/photos/veena1.jpg",
  302: "https://abedainamdarcollege.org.in/assets/images/photos/IMG-20190909-WA0025.jpg",
  303: "https://abedainamdarcollege.org.in/assets/images/photos/WhatsApp_Image_2021-02-16_at_5_51_50_PM2.jpeg",
  304: "https://abedainamdarcollege.org.in/assets/images/photos/Snehal_Madam.jpg",
  305: "https://abedainamdarcollege.org.in/assets/images/photos/download.png",
  306: "https://abedainamdarcollege.org.in/assets/images/photos/Fiaz_Sir-1_Photo2.jpg",
  308: "https://abedainamdarcollege.org.in/assets/images/photos/f996ceabc26a9ba01faf3ebb1bbb3a6222.jpg",
  310: "https://abedainamdarcollege.org.in/assets/images/photos/Photo1.jpg",
  311: "https://abedainamdarcollege.org.in/assets/images/photos/Untitled.png",
  312: "https://abedainamdarcollege.org.in/assets/images/photos/c081686011063da4e5cc785049ac10f1.jpg",
};

const TEACHERS = {
  102: {
    "malegaonkar md alisab nizamuddin": "https://abedainamdarcollege.org.in/assets/images/photos/Ali.JPG",
    "shabana m shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/shabana.jpg",
  },
  103: {
    "shaikh hina kausar": "https://abedainamdarcollege.org.in/assets/images/photos/hina-pic.jpg",
  },
  104: {
    "ms bilqis mazhar sayyed": "https://abedainamdarcollege.org.in/assets/images/photos/Bilqis_Photo.jpg",
  },
  105: {
    "dr mohammad shareef": "https://abedainamdarcollege.org.in/assets/images/photos/sharif.jpeg",
    "mr anees ahmed": "https://abedainamdarcollege.org.in/assets/images/photos/anees.jpeg",
    "mr saquib ali khan": "https://abedainamdarcollege.org.in/assets/images/photos/Saquib_Photo_Latest2.jpg",
    "mr syed nayeem syed yusuf": "https://abedainamdarcollege.org.in/assets/images/photos/Syed_Nayeem.JPG",
  },
  108: {
    "mrs shaikh mehjabeen mohammad yusuf": "https://abedainamdarcollege.org.in/assets/images/photos/Mehjabeen.jpg",
  },
  203: {
    "mrs sameena ashraf jamadar": "https://abedainamdarcollege.org.in/assets/images/photos/Sameena_Mam.jpg",
    "ms insha meerabaksh shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Insha_Mam.jpg",
    "shaikh fatima rafique": "https://abedainamdarcollege.org.in/assets/images/photos/Fatima.jpg",
    "mrs ashwini paresh thopte": "https://abedainamdarcollege.org.in/assets/images/photos/IMG_20190627_152748.jpg",
  },
  204: {
    "asiya pathan": "https://abedainamdarcollege.org.in/assets/images/photos/25aasiya.jpg",
    "dr sadia merchant": "https://abedainamdarcollege.org.in/assets/images/photos/sadia_m5.jpg",
  },
  301: {
    "ms alfiya bagwan": "https://abedainamdarcollege.org.in/assets/images/photos/alfib.jpg",
    "mr mohsin tamboli": "https://abedainamdarcollege.org.in/assets/images/photos/Mohsin_-_Mohsin_Tamboli.jpg",
    "mrs summaiya tamboli": "https://abedainamdarcollege.org.in/assets/images/photos/IMG_20170403_115948_-_Summaiya_Tamboli.jpg",
    "farzana azeem sheikh": "https://abedainamdarcollege.org.in/assets/images/photos/farzana.jpg",
    "mr kamil khan": "https://abedainamdarcollege.org.in/assets/images/photos/kamil.jpg",
    "mr sohail sayyed": "https://abedainamdarcollege.org.in/assets/images/photos/suhailphoto.jpg",
  },
  302: {
    "ms pradnya ravindra gajengi": "https://abedainamdarcollege.org.in/assets/images/photos/Pradnya1.jpg",
    "mrs namita amrutkar": "https://abedainamdarcollege.org.in/assets/images/photos/namitaphoto1.jpg",
    "mrs sana kashif shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Sana.jpg",
    "mrs madhuri mukul modak": "https://abedainamdarcollege.org.in/assets/images/photos/photo_madhuri1.jpg",
    "ms sadiya dilawar inamdar": "https://abedainamdarcollege.org.in/assets/images/photos/Sadiya-compressed.jpg",
    "mrs saba vahid shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Saba.jpg",
  },
  303: {
    "mr amin shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/New_Picture4.jpg",
    "dr doke kailas mahadeo": "https://abedainamdarcollege.org.in/assets/images/photos/Doke_Sir.png",
    "dr yusufi mujahid": "https://abedainamdarcollege.org.in/assets/images/photos/YM.png",
    "ms nazneen shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/NJ.png",
    "dr sayyed nazia": "https://abedainamdarcollege.org.in/assets/images/photos/NT.png",
    "dr anees pangal": "https://abedainamdarcollege.org.in/assets/images/photos/facebook_1607334274596_6741648577278007798.jpg",
    "dr javed shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/IMG_20201110_154220.jpg",
    "dr siraj b shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/siraj.png",
    "ms darakhsha ansari": "https://abedainamdarcollege.org.in/assets/images/photos/daraksha.jpg",
    "dr yaseen i shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/New_Picture6.jpg",
  },
  304: {
    "mrs shilpa pranav tambe": "https://abedainamdarcollege.org.in/assets/images/photos/Shilpa.jpg",
    "mrs nusarat shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/NSS.jpg",
    "mrs vaishali s prabhune": "https://abedainamdarcollege.org.in/assets/images/photos/VSP.jpg",
    "mrs gauri devasthale": "https://abedainamdarcollege.org.in/assets/images/photos/GSD.jpg",
    "dr madhavi deepaji rane": "https://abedainamdarcollege.org.in/assets/images/photos/DSC_5270_-_Dr__Madhavi_Rane1.jpg",
    "dr jaspal kaur oberoi": "https://abedainamdarcollege.org.in/assets/images/photos/JKO.jpg",
    "mrs amrita m bhatia": "https://abedainamdarcollege.org.in/assets/images/photos/AMB.jpg",
  },
  306: {
    "prof rabia habib sayyed": "https://abedainamdarcollege.org.in/assets/images/photos/Rabia_Photo12.jpg",
    "prof atiya irfan shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Atiya_Photo163.jpg",
  },
  307: {
    "mr sohail tasir ahmed bagwan": "https://abedainamdarcollege.org.in/assets/images/photos/photo_50KB.jpg",
  },
  308: {
    "dr nusrat perween": "https://abedainamdarcollege.org.in/assets/images/photos/nusrat1.png",
  },
  310: {
    "mr yashwant madake": "https://abedainamdarcollege.org.in/assets/images/photos/Picture_0031.jpg",
    "ms ansari ishrat jahan": "https://abedainamdarcollege.org.in/assets/images/photos/IMG_20200505_101018300_HDR1.jpg",
    "ms asma d kazi": "https://abedainamdarcollege.org.in/assets/images/photos/asma_21.jpeg",
  },
  311: {
    "prof asif sandu shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/a-4.jpg",
  },
  312: {
    "erum f h kazi": "https://abedainamdarcollege.org.in/assets/images/photos/erum_pic.jpg",
  },
};

const EVENTS = {
  102: {
    "students interview by the media": "https://abedainamdarcollege.org.in/assets/images/event/si1.jpg",
    "inter collegiate mock parliament": "https://abedainamdarcollege.org.in/assets/images/event/mock_parliament.jpg",
    "celebration of human rights day": "https://abedainamdarcollege.org.in/assets/images/event/human_rights.jpg",
    "constitution tree": "https://abedainamdarcollege.org.in/assets/images/event/constitution_tree.jpg",
    "freshers party celebration": "https://abedainamdarcollege.org.in/assets/images/event/freshers.jpg",
    "national voters day": "https://abedainamdarcollege.org.in/assets/images/event/v2.jpg",
    "independence day celebration": "https://abedainamdarcollege.org.in/assets/images/event/id1.jpg",
    "street play": "https://abedainamdarcollege.org.in/assets/images/event/sp1.jpg",
    "guest lectures": "https://abedainamdarcollege.org.in/assets/images/event/gl1.jpg",
    "national unity day": "https://abedainamdarcollege.org.in/assets/images/event/ud1.jpg",
    "the constitution day": "https://abedainamdarcollege.org.in/assets/images/event/cd1.jpg",
    "international women s day celebration": "https://abedainamdarcollege.org.in/assets/images/event/Wd1.jpg",
    "poster competition": "https://abedainamdarcollege.org.in/assets/images/event/pc1.jpg",
    "students presentation": "https://abedainamdarcollege.org.in/assets/images/event/stp1.jpg",
    "academic workshops": "https://abedainamdarcollege.org.in/assets/images/event/ws1.jpg",
  },
  103: {
    "extra curricular activities": "https://abedainamdarcollege.org.in/assets/images/event/extra.png",
    "paper presentation": "https://abedainamdarcollege.org.in/assets/images/event/presentation1.png",
    "study tour": "https://abedainamdarcollege.org.in/assets/images/event/study_tour.png",
    "guest lectures": "https://abedainamdarcollege.org.in/assets/images/event/guest_lectures.png",
    "street play": "https://abedainamdarcollege.org.in/assets/images/event/sStreet.png",
    "farewell": "https://abedainamdarcollege.org.in/assets/images/event/farewell.png",
    "quiz competition": "https://abedainamdarcollege.org.in/assets/images/event/s.png",
    "group discussion": "https://abedainamdarcollege.org.in/assets/images/event/g.png",
    "poster competition": "https://abedainamdarcollege.org.in/assets/images/event/p.png",
    "field visit": "https://abedainamdarcollege.org.in/assets/images/event/field.png",
  },
  104: {
    "autonomous certificate course": "https://abedainamdarcollege.org.in/assets/images/event/Valedictory.jpg",
    "psyched up students fest": "https://abedainamdarcollege.org.in/assets/images/event/IMG_20191001_113741.jpg",
    "guest lecture": "https://abedainamdarcollege.org.in/assets/images/event/Guest_Lecture_Nida_Shaikh_3.jpg",
  },
  105: {
    "budgetopedia 2020 budget exhibition": "https://abedainamdarcollege.org.in/assets/images/event/Budget_Exhibition-compressed.jpg",
    "budgetopedia 2020": "https://abedainamdarcollege.org.in/assets/images/event/Budgetopedia_-_2020-min__1607688595_117_197_126_196.jpg",
    "budgetopedia 2020 guest lecture": "https://abedainamdarcollege.org.in/assets/images/event/Budget_-_Guest_Lecture-compressed.jpg",
    "guest lecture on the role of rbi in the indian banking system": "https://abedainamdarcollege.org.in/assets/images/event/G-compressed.jpg",
    "budgetopedia 2020 live demonstration of the union budget": "https://abedainamdarcollege.org.in/assets/images/event/Live_Presentation_-_Union_Budget_1-compressed.jpg",
    "short term course on application of scientific tools for data analysis": "https://abedainamdarcollege.org.in/assets/images/event/Short_Term_Course-min-compressed.jpg",
    "institutional visit to the college of agricultural banking shivajinagar": "https://abedainamdarcollege.org.in/assets/images/event/Institutional_Visit-compressed.jpg",
  },
  201: {
    "commfest": "https://abedainamdarcollege.org.in/assets/images/event/image020.jpg",
  },
  203: {
    "poster and model competition": "https://abedainamdarcollege.org.in/assets/images/event/PosterModel.jpg",
    "computer networking working models activity": "https://abedainamdarcollege.org.in/assets/images/event/CNProject.jpg",
    "street play on technology": "https://abedainamdarcollege.org.in/assets/images/event/StreetPlay1.jpg",
    "pta meet for parents of f y b b a c a 2019 20": "https://abedainamdarcollege.org.in/assets/images/event/PTA.jpg",
    "welcome meet of f y b b a c a 2019 students": "https://abedainamdarcollege.org.in/assets/images/event/FreshersParty.jpg",
    "guest lecture on career guidance 2018 19": "https://abedainamdarcollege.org.in/assets/images/event/CareerGuidance.jpg",
  },
  204: {
    "research report on industrial visit": "https://abedainamdarcollege.org.in/assets/images/event/2_1.jpg",
    "guest lecture on cyber security": "https://abedainamdarcollege.org.in/assets/images/event/4_1.jpg",
    "guest lecture on basics of stock market": "https://abedainamdarcollege.org.in/assets/images/event/5_1.jpg",
    "commerce pg orientation programme": "https://abedainamdarcollege.org.in/assets/images/event/6_1.jpg",
    "footwear donation drive with barefoot foundation": "https://abedainamdarcollege.org.in/assets/images/event/1_11.jpg",
    "swachhata hi sewa plastic waste collection and recycling drive": "https://abedainamdarcollege.org.in/assets/images/event/66_1.jpg",
    "certificate course on marketing skills in real estate": "https://abedainamdarcollege.org.in/assets/images/event/666_1.jpg",
    "human values and professional ethics": "https://abedainamdarcollege.org.in/assets/images/event/666666_1.jpg",
    "fresher s party and teacher s day celebration": "https://abedainamdarcollege.org.in/assets/images/event/3_1.jpg",
  },
  301: {
    "one week online fdp on effective teaching and learning using ict tools": "https://abedainamdarcollege.org.in/assets/images/event/Untitled.jpg",
    "orphanage visit": "https://abedainamdarcollege.org.in/assets/images/event/Orphanage1.png",
    "cyber security guest lecture": "https://abedainamdarcollege.org.in/assets/images/event/python.jpg",
    "blind coding competition": "https://abedainamdarcollege.org.in/assets/images/event/aa.jpg",
    "model and poster competition": "https://abedainamdarcollege.org.in/assets/images/event/aa1.jpg",
    "food fiesta": "https://abedainamdarcollege.org.in/assets/images/event/aa2.jpg",
    "career opportunities in java": "https://abedainamdarcollege.org.in/assets/images/event/aa3.jpg",
    "freshers party": "https://abedainamdarcollege.org.in/assets/images/event/aa4.jpg",
    "adios 2k20 farewell first batch of b c a science": "https://abedainamdarcollege.org.in/assets/images/event/aa5.jpg",
    "one week fdp on python 3 4 3": "https://abedainamdarcollege.org.in/assets/images/event/fdp.jpg",
  },
  302: {
    "induction program": "https://abedainamdarcollege.org.in/assets/images/event/Induction2_.jpg",
    "guest lecture on information security": "https://abedainamdarcollege.org.in/assets/images/event/Guest_Lectuer_100kb.jpeg",
    "tech tonic 2023": "https://abedainamdarcollege.org.in/assets/images/event/compfest.jpg",
    "national workshop on content creation and delivery of moocs through swayam": "https://abedainamdarcollege.org.in/assets/images/event/resizeimage_100.jpg",
  },
  303: {
    "demo on chemistry behind superstitions": "https://abedainamdarcollege.org.in/assets/images/event/9.jpg",
    "collage competition": "https://abedainamdarcollege.org.in/assets/images/event/WhatsApp_Image_2024-12-30_at_4_51_00_PM_(1).jpeg",
    "computer aided drug design and discovery caddd 2024": "https://abedainamdarcollege.org.in/assets/images/event/CADD.jpg",
    "guest lecture on health education and awareness": "https://abedainamdarcollege.org.in/assets/images/event/l1.jpg",
    "guest lecture on why study abroad": "https://abedainamdarcollege.org.in/assets/images/event/L2.jpg",
    "students research paper presentation": "https://abedainamdarcollege.org.in/assets/images/event/New_Picture_(3).jpg",
    "parent teacher meeting": "https://abedainamdarcollege.org.in/assets/images/event/p12.jpg",
    "boys sports competition 2023": "https://abedainamdarcollege.org.in/assets/images/event/s1.jpg",
    "online guest lecture on metal organic coordination polymers and opportunities in research": "https://abedainamdarcollege.org.in/assets/images/event/13.jpg",
    "guest lecture on opportunities for higher education and careers abroad": "https://abedainamdarcollege.org.in/assets/images/event/51.jpg",
    "science fest 2023": "https://abedainamdarcollege.org.in/assets/images/event/61.jpg",
    "science quiz": "https://abedainamdarcollege.org.in/assets/images/event/7.jpg",
    "guest lecture on symptoms causes and treatments of pcod": "https://abedainamdarcollege.org.in/assets/images/event/32.jpg",
    "parent teacher meeting 2024 25": "https://abedainamdarcollege.org.in/assets/images/event/41.jpg",
    "scholarships and mentoring for women in chemistry and allied areas": "https://abedainamdarcollege.org.in/assets/images/event/23.jpg",
  },
  304: {
    "seminar competition on tumor immunology": "https://abedainamdarcollege.org.in/assets/images/event/pic1.jpg",
    "national conference on phage a boon in disguise 2020": "https://abedainamdarcollege.org.in/assets/images/event/Ev.jpg",
    "conference on ingenious trends in life sciences": "https://abedainamdarcollege.org.in/assets/images/event/ev1.jpg",
    "zara yaad karo kurbani patriotic song competition": "https://abedainamdarcollege.org.in/assets/images/event/Pic_1_(1).jpg",
    "seminar competition on recent developments in microbiology": "https://abedainamdarcollege.org.in/assets/images/event/pic.jpg",
    "workshop on implementation of m sc i restructured syllabus": "https://abedainamdarcollege.org.in/assets/images/event/Event_1.jpg",
    "guest lecture on the role of microbiologists in industry": "https://abedainamdarcollege.org.in/assets/images/event/Pic2.jpg",
  },
  305: {
    "science exhibition": "https://abedainamdarcollege.org.in/assets/images/event/Science_Exhibition1.png",
    "student s seminar": "https://abedainamdarcollege.org.in/assets/images/event/Seminar1.jpg",
  },
  306: {
    "solar lamp making workshop": "https://abedainamdarcollege.org.in/assets/images/event/solar_lamp.jpg",
    "guest lecture on electronic waste": "https://abedainamdarcollege.org.in/assets/images/event/E-Waste.png",
  },
  307: {
    "teachers training workshop wow and how an exploration into physics": "https://abedainamdarcollege.org.in/assets/images/event/teacher.jpg",
    "workshop on assembling a solar lamp": "https://abedainamdarcollege.org.in/assets/images/event/solar_photo1.jpg",
  },
  308: {
    "f y b sc zoology visit to savitribai phule pune university": "https://abedainamdarcollege.org.in/assets/images/event/fy.png",
    "visit to aquaculture centre hadapsar manjiri fish farm": "https://abedainamdarcollege.org.in/assets/images/event/sy.png",
  },
  310: {
    "guest lecture on successful strategies in teaching and learning mathematics": "https://abedainamdarcollege.org.in/assets/images/event/Guest_Lecture.JPG",
    "interactive session on math yes we can": "https://abedainamdarcollege.org.in/assets/images/event/Math_Yes_we_can.jpg",
  },
  311: {
    "two day state level conference on conservation of biodiversity": "https://abedainamdarcollege.org.in/assets/images/event/Conference1.jpg",
    "online seminar competition for f y b sc": "https://abedainamdarcollege.org.in/assets/images/event/seminar_competition_FY_7_dec_2020_.jpg",
    "online seminar competition for s y b sc": "https://abedainamdarcollege.org.in/assets/images/event/SYBSC_seminar_competition_28_11_2020.jpg",
    "online essay writing competition for 74th independence day": "https://abedainamdarcollege.org.in/assets/images/event/Small_size_6.jpg",
  },
  312: {
    "conference on carbon audit and green economics": "https://abedainamdarcollege.org.in/assets/images/event/Conference2.jpg",
    "eco fest": "https://abedainamdarcollege.org.in/assets/images/event/Eco_fest_pic1.png",
    "film screening water crisis and water conservation": "https://abedainamdarcollege.org.in/assets/images/event/Film_screening_2.png",
    "study visit to katraj dairy": "https://abedainamdarcollege.org.in/assets/images/event/Katraj_dairy2.jpg",
    "study visit to rajiv gandhi zoological park katraj": "https://abedainamdarcollege.org.in/assets/images/event/Katraj_zoo_12.jpg",
    "guest lecture on ornithology": "https://abedainamdarcollege.org.in/assets/images/event/Ornithology.jpg",
    "poster competition on water conservation": "https://abedainamdarcollege.org.in/assets/images/event/Poster.jpg",
    "guest lecture on menstruation and eco friendly products": "https://abedainamdarcollege.org.in/assets/images/event/Radhika.jpg",
    "guest lecture on global warming and climate change": "https://abedainamdarcollege.org.in/assets/images/event/Sayyed.jpg",
    "science exhibition": "https://abedainamdarcollege.org.in/assets/images/event/Science_fair.jpg",
    "tree plantation": "https://abedainamdarcollege.org.in/assets/images/event/Tree_planation.jpg",
    "guest lecture on watershed management": "https://abedainamdarcollege.org.in/assets/images/event/Watershed.jpg",
    "demo session on the working of a solar cooker": "https://abedainamdarcollege.org.in/assets/images/event/Solar_Cooker.jpg",
    "guest lecture on biodiversity": "https://abedainamdarcollege.org.in/assets/images/event/Varad_Giri.jpg",
    "study visit to soil survey department shivajinagar": "https://abedainamdarcollege.org.in/assets/images/event/Soil_Survey.jpg",
    "guest lecture on saving tigers and human wildlife conflict": "https://abedainamdarcollege.org.in/assets/images/event/Footloose_5_.jpg",
    "street play on environmental conservation": "https://abedainamdarcollege.org.in/assets/images/event/Street_play.jpg",
    "careers in environmental science and sustainability in daily life": "https://abedainamdarcollege.org.in/assets/images/event/Career_in_evs.jpg",
    "film screening and discussion on manual scavenging": "https://abedainamdarcollege.org.in/assets/images/event/Nischay.jpg",
  },
};

const ACHIEVEMENTS = {
  102: {
    "shahbaz maniyar": "https://abedainamdarcollege.org.in/assets/images/photos/shahebaz.jpg",
  },
  103: {
    "aminath leena ali": "https://abedainamdarcollege.org.in/assets/images/photos/1-ConvertImage.jpg",
    "pinitod ghausulaazam moinuddin": "https://abedainamdarcollege.org.in/assets/images/photos/az-ConvertImage.jpg",
    "farida patanwala": "https://abedainamdarcollege.org.in/assets/images/photos/faree-ConvertImage.jpg",
    "rehana mehmood shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/mrs-shaukat-ConvertImage.jpg",
    "khan amreen ayyub": "https://abedainamdarcollege.org.in/assets/images/photos/am-ConvertImage.jpg",
    "shaikh bushra vazir ahmed": "https://abedainamdarcollege.org.in/assets/images/photos/Bushra.JPG",
    "jobel vemai": "https://abedainamdarcollege.org.in/assets/images/photos/Jobel.jpg",
    "s zorempuii": "https://abedainamdarcollege.org.in/assets/images/photos/ZOREMPUII.jpg",
    "vebuzo kezo": "https://abedainamdarcollege.org.in/assets/images/photos/VEBUZU.jpg",
    "herakali yeptho": "https://abedainamdarcollege.org.in/assets/images/photos/HERAKALI.jpg",
    "vanessa lalruatpuii": "https://abedainamdarcollege.org.in/assets/images/photos/venessa.png",
    "nongozo locho": "https://abedainamdarcollege.org.in/assets/images/photos/NONGOZO.jpg",
    "nandre aniket uddhav": "https://abedainamdarcollege.org.in/assets/images/photos/ANi.jpg",
  },
  104: {
    "ms maria rahim": "https://abedainamdarcollege.org.in/assets/images/photos/Mariya_Rahim.jpg",
    "syba and tyba students ay 2019 20": "https://abedainamdarcollege.org.in/assets/images/photos/IMG-20201212-WA0002.jpg",
  },
  105: {
    "ms yasmin shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Yasmin.jpg",
    "mr abrar shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Abrar.jpg",
    "mr imtimoa": "https://abedainamdarcollege.org.in/assets/images/photos/Imtimoa.jpg",
    "mr somesh morampalle": "https://abedainamdarcollege.org.in/assets/images/photos/Somesh.jpg",
    "ms nayeem sayed": "https://abedainamdarcollege.org.in/assets/images/photos/Naeem.jpg",
    "ms azima shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Azima.jpg",
    "ms khilola karimova": "https://abedainamdarcollege.org.in/assets/images/photos/Khilola.jpg",
    "ms gulnoza bakhtiyorova": "https://abedainamdarcollege.org.in/assets/images/photos/Gulnoza.jpg",
  },
  108: {
    "mulani shahnawaz shakil": "https://abedainamdarcollege.org.in/assets/images/photos/Shahnawaz.jpeg",
    "sayyed shagufta": "https://abedainamdarcollege.org.in/assets/images/photos/shagufta.JPG",
  },
  203: {
    "ms ahmed tayyeba irshad": "https://abedainamdarcollege.org.in/assets/images/photos/tab1.PNG",
  },
  204: {
    "ebrahim saifuddin nimuchwala": "https://abedainamdarcollege.org.in/assets/images/photos/211111199999.jpg",
    "siddiqui amreen mohammed yunus": "https://abedainamdarcollege.org.in/assets/images/photos/AMREEN_S_PIC.jpg",
    "contractor tasneem kaizer": "https://abedainamdarcollege.org.in/assets/images/photos/99999.jpg",
    "pathan asiya mukhtar": "https://abedainamdarcollege.org.in/assets/images/photos/199999.jpg",
    "rananaware komal balasaheb": "https://abedainamdarcollege.org.in/assets/images/photos/1199999.jpg",
    "shaikh saba liyakat": "https://abedainamdarcollege.org.in/assets/images/photos/11199999.jpg",
    "afnan azad shahab": "https://abedainamdarcollege.org.in/assets/images/photos/111199999.jpg",
    "kutchhi naila jaffar": "https://abedainamdarcollege.org.in/assets/images/photos/1111199999.jpg",
    "dhanashree vitthal sawant": "https://abedainamdarcollege.org.in/assets/images/photos/11111199999.jpg",
  },
  301: {
    "ms baig saba abrar": "https://abedainamdarcollege.org.in/assets/images/photos/bb2.jpg",
    "fy sy ty students of bca science": "https://abedainamdarcollege.org.in/assets/images/photos/IMG_1136.jpg",
    "mr amir tirandaz": "https://abedainamdarcollege.org.in/assets/images/photos/aa.jpg",
    "ms misbah khatri": "https://abedainamdarcollege.org.in/assets/images/photos/aa1.jpg",
    "ms sherin james": "https://abedainamdarcollege.org.in/assets/images/photos/aa2.jpg",
    "mr sanket tiwari": "https://abedainamdarcollege.org.in/assets/images/photos/aa3.jpg",
    "ms soofia shamin": "https://abedainamdarcollege.org.in/assets/images/photos/aa4.jpg",
    "mr chejring sangma": "https://abedainamdarcollege.org.in/assets/images/photos/bb.jpg",
    "mr shaikh saifuddin": "https://abedainamdarcollege.org.in/assets/images/photos/bb1.jpg",
  },
  302: {
    "sajeda salim shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Saj.png",
    "namita gholap": "https://abedainamdarcollege.org.in/assets/images/photos/namita.png",
    "sadiya dilawar inamdar": "https://abedainamdarcollege.org.in/assets/images/photos/1.JPG",
  },
  303: {
    "ms naziya sajjad jummal": "https://abedainamdarcollege.org.in/assets/images/photos/12.jpg",
    "ms shaikh sadika ibrahim": "https://abedainamdarcollege.org.in/assets/images/photos/New_Picture7.jpg",
    "mr mishra bramhacharan": "https://abedainamdarcollege.org.in/assets/images/photos/New_Picture9.jpg",
    "mr istiaq jeelani": "https://abedainamdarcollege.org.in/assets/images/photos/Ishtiaq_Jeelani.jpg",
    "mr miqdad maqbool dafedar": "https://abedainamdarcollege.org.in/assets/images/photos/10.jpg",
    "ms ashti jalil firfire": "https://abedainamdarcollege.org.in/assets/images/photos/11.jpg",
    "ms ramzan asma abdul aziz": "https://abedainamdarcollege.org.in/assets/images/photos/New_Picture_(2).jpg",
  },
  304: {
    "kirti mudliyar zoya khan kousar sheikh asma parkar": "https://abedainamdarcollege.org.in/assets/images/photos/Kousar.jpg",
    "shubham bhosale and ayesha shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Ayesha_and_Shubham.jpg",
    "ansari zainab nasreen amin khan shabana": "https://abedainamdarcollege.org.in/assets/images/photos/Dyanmic_microbes.jpg",
    "adam merlyn": "https://abedainamdarcollege.org.in/assets/images/photos/MERYLN.jpg",
    "kirti mudliyar dhanashree pasalkar": "https://abedainamdarcollege.org.in/assets/images/photos/Kirti.jpg",
  },
  306: {
    "deshmukh aisha and chichkar iffat": "https://abedainamdarcollege.org.in/assets/images/photos/Ashwini1.png",
    "swaleha khan": "https://abedainamdarcollege.org.in/assets/images/photos/Sawleha-Photo1.jpg",
    "sayali dhende": "https://abedainamdarcollege.org.in/assets/images/photos/Sayali_Photo.jpg",
    "sajeda shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Sajeda_Photo.jpg",
    "priyanka swami": "https://abedainamdarcollege.org.in/assets/images/photos/Priyanka_Photo1.jpg",
    "vrushali tribhuvan": "https://abedainamdarcollege.org.in/assets/images/photos/Vrushali_Photo1.jpg",
    "mr ashwini raj": "https://abedainamdarcollege.org.in/assets/images/photos/Ashwini.png",
    "shaikh tausif nisaroddin shaikh taufiq nisaroddin khindkar rohit mahadev": "https://abedainamdarcollege.org.in/assets/images/photos/Quadcopter_Photo.jpg",
    "ms afreen khan and ms prajapati rinki": "https://abedainamdarcollege.org.in/assets/images/photos/MIT_College_SYBSC(Electronics).jpg",
    "mr nihal yusuf and mr abhishek kumar": "https://abedainamdarcollege.org.in/assets/images/photos/SYBCS_MIT_College.jpg",
  },
  307: {
    "ms nabila sayyed and rafa taskin shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Student_ach.jpg",
  },
  308: {
    "nusrat perween": "https://abedainamdarcollege.org.in/assets/images/photos/nusratb.png",
    "neha salim patel": "https://abedainamdarcollege.org.in/assets/images/photos/neha.png",
    "khara sangeeta": "https://abedainamdarcollege.org.in/assets/images/photos/sangeeta.png",
    "mallik bilkish": "https://abedainamdarcollege.org.in/assets/images/photos/bil.png",
    "shaikh afreen farukh": "https://abedainamdarcollege.org.in/assets/images/photos/afreen.png",
  },
  310: {
    "m sc mathematics students": "https://abedainamdarcollege.org.in/assets/images/photos/FASHION_SHOW.jpg",
    "ansari saefullah": "https://abedainamdarcollege.org.in/assets/images/photos/Prize_In_Quize.jpg",
    "ansari mohammad mubeen": "https://abedainamdarcollege.org.in/assets/images/photos/Seminar.jpg",
  },
  311: {
    "ms sayyed juveriya n ms shaikh bushra ms uzma parkar ms swaleha s kazi": "https://abedainamdarcollege.org.in/assets/images/photos/science_fair_bushra.jpg",
    "miss arsheen sayyed miss sana bagwan miss afreen shaikh": "https://abedainamdarcollege.org.in/assets/images/photos/Miss__Arsheen_Sayyed_Botanica_2016_.jpg",
  },
  312: {
    "ms radhika dhingra": "https://abedainamdarcollege.org.in/assets/images/photos/Radhika_.jpg",
    "mr indraneel kulkarni": "https://abedainamdarcollege.org.in/assets/images/photos/Indraneel.jpg",
    "ms ayesha khatib": "https://abedainamdarcollege.org.in/assets/images/photos/Ayesha_.jpg",
    "ms mussarat baig": "https://abedainamdarcollege.org.in/assets/images/photos/Mussu_.jpg",
    "ms janhavi hedge": "https://abedainamdarcollege.org.in/assets/images/photos/Janhavi.jpg",
    "ms zeeba rohile": "https://abedainamdarcollege.org.in/assets/images/photos/Zeeba_.jpg",
  },
};

const normKey = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const pick = (map, key) => {
  const name = normKey(key);
  return name ? map[name] : undefined;
};

const withPhoto = (item, photo) => (item && !item.photo && photo ? { ...item, photo } : item);
const withImg = (item, img) => (item && !item.img && img ? { ...item, img } : item);

export function withDepartmentImages(data, id) {
  if (!data) return data;

  const hodPhoto = HOD[id];
  const teacherPhotos = TEACHERS[id] ?? {};
  const eventPhotos = EVENTS[id] ?? {};
  const achievementPhotos = ACHIEVEMENTS[id] ?? {};

  const events = (data.events ?? []).map((event) =>
    withImg(event, pick(eventPhotos, event.name)),
  );
  const wideCover = events.find((event) => event.img)?.img;

  return {
    ...data,
    // Prefer a landscape event photo for the hero; otherwise keep the gradient.
    coverImg: data.coverImg || wideCover,
    hod: data.hod ? withPhoto(data.hod, hodPhoto) : data.hod,
    teachers: (data.teachers ?? []).map((person) =>
      withPhoto(person, pick(teacherPhotos, person.name)),
    ),
    events,
    achievements: (data.achievements ?? []).map((student) =>
      withImg(student, pick(achievementPhotos, student.name)),
    ),
  };
}
