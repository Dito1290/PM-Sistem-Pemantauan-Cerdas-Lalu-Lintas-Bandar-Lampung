/** Found pictures used on the site. Each one is credited in the landing footer. */
export type Credit = {
  title: string;
  creator: string;
  license: string;
  page: string;
  usedFor: string;
  /** Where the picture was found; Wikimedia Commons when left out. */
  via?: string;
};

export const CREDITS: Credit[] = [
  {
    title: "Skyline of Bandar Lampung from Bukit Randu Hotel, 29 December 2019 (1)",
    creator: "Firzafp",
    license: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Skyline_of_Bandar_Lampung_from_Bukit_Randu_Hotel,_29_December_2019_(1).jpg",
    usedFor: "panorama di beranda (diperkecil)",
  },

  {
    title: "Mobil di jalan pada siang hari",
    creator: "Nuril Ahsan",
    license: "Lisensi Unsplash",
    page: "https://unsplash.com/id/foto/mobil-di-jalan-pada-siang-hari-kC61gj25D5U",
    usedFor: "foto contoh di cara kerja, Jl. Ahmad Yani, Surabaya (dicerahkan, pelat nomor diburamkan)",
    via: "Unsplash",
  },
  {
    title: "Jalan Raden Intan - Bandar Lampung",
    creator: "Firzafp",
    license: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Jalan_Raden_Intan_-_Bandar_Lampung,_LP_(1).jpg",
    usedFor: "gambar contoh kamera di mode demo (dipotong 16:9)",
  },
  {
    title: "Jalan Pangeran Antasari - Bandar Lampung (2)",
    creator: "Firzafp",
    license: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Jalan_Pangeran_Antasari_-_Bandar_Lampung,_LP_(29_December_2019)_(2).jpg",
    usedFor: "gambar contoh kamera di mode demo (dipotong 16:9)",
  },
  {
    title: "Bundaran Tugu Adipura Bandar Lampung",
    creator: "Sakurai Midori",
    license: "CC BY-SA 3.0",
    page: "https://commons.wikimedia.org/wiki/File:Bundaran_Tugu_Adipura_Bandar_Lampung.JPG",
    usedFor: "gambar contoh kamera di mode demo (dipotong 16:9)",
  },
];
