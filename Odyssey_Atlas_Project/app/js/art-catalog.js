/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — CURATED ARTWORK CATALOG (art-catalog.js)
   Maps all 21 episode folders in ../Art/ to Odyssey locations, clusters, and
   sub-sites in chronological narrative order with verified artist credits
   and tailored focal-point framing (object-position) for portrait artworks.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  function artPath(folder, filename) {
    return "../Art/" + encodeURIComponent(folder) + "/" + encodeURIComponent(filename);
  }

  var ART_COLLECTIONS = {
    Olympus: [
      {
        src: artPath("Olympus", "05farnes.jpg"),
        title: "The Council of the Gods",
        artist: "Raphael & Workshop (Villa Farnesina, 1517–1518)",
        position: "50% 48%"
      },
      {
        src: artPath("Olympus", "tumblr_pbwyipt5u01x415njo1_1280.png"),
        title: "Council of Jupiter, Minerva, and Mercury (Book 1)",
        artist: "John Flaxman, engraved by James Parker (1805)",
        position: "50% 48%"
      },
      {
        src: artPath("Olympus", "65655bb49d4433fd0c3d8587d3a9d4c6.jpg"),
        title: "Olympus",
        artist: "Giovanni Battista Tiepolo (c. 1762, Museo del Prado)",
        position: "50% 42%"
      },
      {
        src: artPath("Olympus", "Edward_Lear_-_Mount_Olympus_from_Larissa_Thessaly_Greece_1850-85_-_(MeisterDrucke-1180141).jpg"),
        title: "Mount Olympus from Larissa, Thessaly",
        artist: "Edward Lear (1850–1885)",
        position: "50% 50%"
      }
    ],
    Malea: [
      {
        src: artPath("Malea", "a-shipwreck-in-stormy-seas-1772-claude-joseph-vernet.jpg"),
        title: "A Shipwreck in Stormy Seas",
        artist: "Claude-Joseph Vernet (1772)",
        position: "50% 50%"
      },
      {
        src: artPath("Malea", "ivan-aivazovsky-the-ninth-wave-1850-trivium-art-history.webp"),
        title: "The Ninth Wave",
        artist: "Ivan Aivazovsky (1850, State Russian Museum)",
        position: "50% 50%"
      }
    ],
    Egypt: [
      {
        src: artPath("Egypt", "the-great-temple-of-amon-karnak-the-hypostyle-hall-by-david-roberts-1838-david-roberts.jpg"),
        title: "The Great Temple of Amon, Karnak (Thebes)",
        artist: "David Roberts (1838)",
        position: "50% 48%"
      },
      {
        src: artPath("Egypt", "c23f0235-c664-4a8f-9d90-497948650cba.jpg"),
        title: "The Colossi of Memnon at Thebes",
        artist: "Jean-Léon Gérôme (1857)",
        position: "50% 48%"
      },
      {
        src: artPath("Egypt", "carl-friedrich-heinrich-werner-view-of-t-QLOI0.jpg"),
        title: "The Colossi of Memnon at Thebes",
        artist: "Carl Friedrich Heinrich Werner (1865)",
        position: "50% 46%"
      }
    ],
    Elysium: [
      {
        src: artPath("Elysium", "dream-of-arcadia-thomas-cole-c1838-united-states-scaled.jpg"),
        title: "Dream of Arcadia",
        artist: "Thomas Cole (c. 1838, Denver Art Museum)",
        position: "50% 50%"
      },
      {
        src: artPath("Elysium", "Claude_Lorrain_Pastoral_Landscape.jpg"),
        title: "Pastoral Landscape",
        artist: "Claude Lorrain (17th c.)",
        position: "50% 50%"
      }
    ],
    Troy: [
      {
        src: artPath("Troy", "The_Procession_of_the_Trojan_Horse_in_Troy_by_Giovanni_Domenico_Tiepolo_(cropped).jpg"),
        title: "The Procession of the Trojan Horse in Troy",
        artist: "Giovanni Domenico Tiepolo (c. 1760)",
        position: "50% 45%"
      },
      {
        src: artPath("Troy", "Vlieger de Simon The burning of Troye Sun.jpg"),
        title: "The Burning of Troy",
        artist: "Simon de Vlieger (c. 1640)",
        position: "50% 50%"
      },
      {
        src: artPath("Troy", "1955.0083.jpg"),
        title: "The Burning of Troy",
        artist: "Rombout van Troyen (c. 1650, Spencer Museum of Art)",
        position: "50% 55%"
      }
    ],
    Cicones: [
      {
        src: artPath("Cicones", "battle-with-cicones-1977.jpg"),
        title: "Battle with the Cicones",
        artist: "Romare Bearden (1977, Black Odyssey Series)",
        position: "50% 50%"
      }
    ],
    "Lotus-Eaters": [
      {
        src: artPath("Lotus-Eaters", "Screenshot 2026-11-29 163407.png"),
        title: "The Lotus Eaters",
        artist: "Thomas Moran (1895, Portland Museum of Art)",
        position: "50% 50%"
      },
      {
        src: artPath("Lotus-Eaters", "Robert_Duncanson_-_Land_of_the_Lotos_Eaters.jpg"),
        title: "Land of the Lotus-Eaters",
        artist: "Robert S. Duncanson (1861)",
        position: "50% 50%"
      }
    ],
    Cyclops: [
      {
        src: artPath("Cyclops", "Jakob_Jordaens_009.jpg"),
        title: "Odysseus in the Cave of Polyphemus",
        artist: "Jacob Jordaens (c. 1630–1635)",
        position: "50% 45%"
      },
      {
        src: artPath("Cyclops", "Arnold_Böcklin_-_Odysseus_and_Polyphemus.jpg"),
        title: "Odysseus and Polyphemus",
        artist: "Arnold Böcklin (1896)",
        position: "50% 50%"
      },
      {
        src: artPath("Cyclops", "Turner_-_Ulysses_deriding_Polyphemus_1829.jpg"),
        title: "Ulysses Deriding Polyphemus",
        artist: "J. M. W. Turner (1829)",
        position: "50% 50%"
      }
    ],
    Aeolus: [
      {
        src: artPath("Aeolus", "isaac-moillon-ulysses.jpg"),
        title: "Ulysses at the Court of Aeolus",
        artist: "Isaac Moillon (c. 1650)",
        position: "50% 34%"
      },
      {
        src: artPath("Aeolus", "aeolus-giving-ulysses-the-bag-with-all-the-winds-detail-from-the-room-of-polyphemus-1550-1551-pellegrino-tibaldi.jpg"),
        title: "Aeolus Giving Ulysses the Bag of Winds",
        artist: "Pellegrino Tibaldi (1550–1551)",
        position: "50% 18%"
      },
      {
        src: artPath("Aeolus", "Odysseus_metgezellen_openen_de_zak_met_winden_De_werken_van_Odysseus_(serietitel),_RP-P-OB-66.747.jpg"),
        title: "Odysseus' Companions Open the Bag of Winds",
        artist: "Theodoor van Thulden, after Francesco Primaticcio (1633)",
        position: "50% 50%"
      }
    ],
    Laestygonians: [
      {
        src: artPath("Laestygonians", "Arte_romana,_affreschi_con_storie_dell'odissea_da_via_graziosa,_50_ac_ca._(musei_vaticani)_01.jpg"),
        title: "Odyssey Fresco: The Laestrygonians",
        artist: "Roman Fresco, Via Graziosa (c. 50 BCE, Vatican Museums)",
        position: "50% 50%"
      },
      {
        src: artPath("Laestygonians", "Odysseus_bei_den_Laestrygonen.jpg"),
        title: "Odysseus Among the Laestrygonians",
        artist: "Friedrich Preller the Elder (19th c.)",
        position: "50% 50%"
      }
    ],
    Circe: [
      {
        src: artPath("Circe", "Dosso_Dossi_003.jpg"),
        title: "Circe and Her Lovers in a Landscape",
        artist: "Dosso Dossi (c. 1525)",
        position: "50% 34%"
      },
      {
        src: artPath("Circe", "Circe_Offering_the_Cup_to_Odysseus_(2457_x_4023px_ed.).jpg"),
        title: "Circe Offering the Cup to Odysseus",
        artist: "John William Waterhouse (1891)",
        position: "50% 18%"
      },
      {
        src: artPath("Circe", "J._W._Waterhouse_-_Circe_Invidiosa_-_Google_Art_Project.jpg"),
        title: "Circe Invidiosa",
        artist: "John William Waterhouse (1892)",
        position: "50% 14%"
      }
    ],
    Underworld: [
      {
        src: artPath("Underworld", "underworld-in-the-odyssey-styx-river.jpg"),
        title: "Charon Carrying Souls Across the River Styx",
        artist: "Alexander Litovchenko (1861)",
        position: "50% 38%"
      },
      {
        src: artPath("Underworld", "0a7a41a20e31a13a928f7cc6e7d0e33e.jpg"),
        title: "Odysseus Summoning the Shades of Erebus",
        artist: "Sir William Russell Flint (1924)",
        position: "50% 28%"
      },
      {
        src: artPath("Underworld", "Fuessli_-_Teiresias_Foretells_the_Future_to_Odysseus_1780-1783_-_(MeisterDrucke-1197792).jpg"),
        title: "Tiresias Foretells the Future to Odysseus",
        artist: "Henry Fuseli (1780–1783)",
        position: "50% 35%"
      },
      {
        src: artPath("Underworld", "tumblr_d77a02ce17c13adfcd452920f7ec61e4_4b1623b0_1280.jpg"),
        title: "Pluto's Chariot in the Underworld",
        artist: "Circle of Jan Brueghel the Elder (c. 1600)",
        position: "50% 55%"
      }
    ],
    Sirens: [
      {
        src: artPath("Sirens", "John_William_Waterhouse_-_Ulysses_and_the_Sirens_-_Google_Art_Project.jpg"),
        title: "Ulysses and the Sirens",
        artist: "John William Waterhouse (1891)",
        position: "50% 50%"
      },
      {
        src: artPath("Sirens", "Draper_Herbert_James_Ulysses_and_the_Sirens.jpg"),
        title: "Ulysses and the Sirens",
        artist: "Herbert James Draper (1909)",
        position: "50% 38%"
      }
    ],
    "Scylla&Charybdis": [
      {
        src: artPath("Scylla&Charybdis", "Johann_Heinrich_Füssli_054.jpg"),
        title: "Odysseus in Front of Scylla and Charybdis",
        artist: "Henry Fuseli (1794–1796)",
        position: "50% 62%"
      },
      {
        src: artPath("Scylla&Charybdis", "adolf_hiremy-hirschl-between_scylla_and_charybdis-1910-trivium-art-history-1.webp"),
        title: "Between Scylla and Charybdis",
        artist: "Adolf Hiremy-Hirschl (1910)",
        position: "50% 45%"
      },
      {
        src: artPath("Scylla&Charybdis", "Caught_between_a_rock_and_a_hard_place.jpg"),
        title: "Scylla and Charybdis",
        artist: "Alessandro Allori (1580, Palazzo Salviati)",
        position: "50% 30%"
      },
      {
        src: artPath("Scylla&Charybdis", "OdysseusandScylla.jpg"),
        title: "Odysseus and Scylla",
        artist: "Contemporary Odyssey Oil Painting (2012)",
        position: "50% 45%"
      }
    ],
    Thrinacia: [
      {
        src: artPath("Thrinacia", "tumblr_lxbdsvvKqH1qbhp9xo1_1280.jpg"),
        title: "The Companions of Odysseus Stealing the Cattle of Helios",
        artist: "Pellegrino Tibaldi (1554–1556, Palazzo Poggi)",
        position: "50% 40%"
      },
      {
        src: artPath("Thrinacia", "Odysseus'_men_eat_the_sacred_oxen_of_the_sun_as_his_daughter_informs_him_engraving.jpg"),
        title: "Odysseus' Men Feast on the Cattle of Helios as Lampetia Informs the Sun",
        artist: "Theodoor van Thulden, after Francesco Primaticcio (1633)",
        position: "50% 42%"
      }
    ],
    Ogygia: [
      {
        src: artPath("Ogygia", "odysseus-and-calypso-arnold-bocklin.jpg"),
        title: "Odysseus and Calypso",
        artist: "Arnold Böcklin (1882)",
        position: "50% 45%"
      },
      {
        src: artPath("Ogygia", "Hendrik_van_the_Elder_Balen_-_Ulysses_and_Calypso_(painting_-_(MeisterDrucke-1034372).jpg"),
        title: "Ulysses and Calypso",
        artist: "Hendrik van Balen the Elder (c. 1620)",
        position: "50% 48%"
      },
      {
        src: artPath("Ogygia", "Telemachus_and_the_Nymphs_of_Calypso_MET_DP169393.jpg"),
        title: "Telemachus and the Nymphs of Calypso",
        artist: "Angelica Kauffmann (1782, Metropolitan Museum of Art)",
        position: "50% 42%"
      },
      {
        src: artPath("Ogygia", "00taeibhmlg5xtrs.avif"),
        title: "Calypso's Island of Ogygia",
        artist: "Odyssey Artwork",
        position: "50% 45%"
      }
    ],
    Pylos: [
      {
        src: artPath("Pylos", "Sacrifice_Nestor_Pylos_Meleager_Painter_MAN.jpg"),
        title: "Nestor's Sacrifice at Pylos",
        artist: "Meleager Painter (Attic Red-Figure Vase, c. 400–380 BCE)",
        position: "50% 26%"
      },
      {
        src: artPath("Pylos", "1482318001_-_Telemachus_and_Pisistratus_parting_at_Pylos.jpg"),
        title: "Telemachus and Pisistratus Parting at Pylos",
        artist: "Tako Hajo Jelgersma (18th c.)",
        position: "50% 52%"
      }
    ],
    Sparta: [
      {
        src: artPath("Sparta", "Helen_Menelaus_Louvre_G424.jpg"),
        title: "Helen and Menelaus",
        artist: "Attic Red-Figure Krater (Louvre G424, c. 450 BCE)",
        position: "50% 34%"
      },
      {
        src: artPath("Sparta", "Helena_und_Menelaos_(Tischbein).jpg"),
        title: "Helen and Menelaus",
        artist: "Johann Heinrich Wilhelm Tischbein (1816)",
        position: "50% 20%"
      },
      {
        src: artPath("Sparta", "helen-menelaus-telemachus.jpg"),
        title: "Helen Recognizing Telemachus at the Court of Menelaus",
        artist: "Jean-Jacques Lagrenée (1795)",
        position: "50% 42%"
      },
      {
        src: artPath("Sparta", "Screenshot 2026-11-29 164428.png"),
        title: "Helen Presenting the Robe to Telemachus",
        artist: "Angelica Kauffmann (Engraved c. 1780s)",
        position: "50% 34%"
      }
    ],
    Proteus: [
      {
        src: artPath("Proteus", "Menelaus_Proteus_engraving_achillis_1574.jpg"),
        title: "Menelaus Wrestling Proteus",
        artist: "Giulio Bonasone, for Achille Bocchi (1555/1574)",
        position: "50% 48%"
      },
      {
        src: artPath("Proteus", "Andre_Bonamy_-_Odyssee_dHomere_Menelas_returning_from_the_Trojan_War_capturing_with_his_compani_-_(MeisterDrucke-1430080).jpg"),
        title: "Menelaus Capturing Proteus with His Companions",
        artist: "André Bonamy (18th c.)",
        position: "50% 50%"
      }
    ],
    Scheria: [
      {
        src: artPath("Scheria", "Αχίλλειο_στην_Κέρκυρα_στον_οικισμό_Γαστουρίου(photosiotas)_(34).jpg"),
        title: "Odysseus Appealing to Nausicaa",
        artist: "Achilleion Palace Collection, Corfu (19th c.)",
        position: "50% 32%"
      },
      {
        src: artPath("Scheria", "Odysseus_en_Nausikaä_Rijksmuseum_SK-A-4278.jpeg"),
        title: "Odysseus and Nausicaa",
        artist: "Joachim von Sandrart the Elder (c. 1640, Rijksmuseum)",
        position: "50% 45%"
      }
    ],
    Ithaca: [
      {
        src: artPath("Ithaca", "c1d3ab72-1ef4-437c-8f91-46e36c143153_3000.jpg"),
        title: "Penelope Unraveling Her Web by Lamp-Light",
        artist: "Joseph Wright of Derby (1783–1784, J. Paul Getty Museum)",
        position: "50% 42%"
      },
      {
        src: artPath("Ithaca", "JohnWilliamWaterhouse-PenelopeandtheSuitors(1912).jpg"),
        title: "Penelope and the Suitors",
        artist: "John William Waterhouse (1912)",
        position: "50% 42%"
      },
      {
        src: artPath("Ithaca", "MEYNIER_-_Telemachus,_Urged_by_Mentor,_Leaving_the_Island_of_Calypso.jpg"),
        title: "Telemachus Urged by Mentor",
        artist: "Charles Meynier (c. 1800)",
        position: "50% 32%"
      },
      {
        src: artPath("Ithaca", "Bouguereau_Ulysse_et_Euryclée.jpg"),
        title: "Ulysses Recognized by Eurycleia",
        artist: "William-Adolphe Bouguereau (1849)",
        position: "50% 36%"
      },
      {
        src: artPath("Ithaca", "The Trial of the Bow.jpg"),
        title: "The Trial of the Bow",
        artist: "N. C. Wyeth (1929)",
        position: "50% 68%"
      },
      {
        src: artPath("Ithaca", "The_Suitors_by_Gustave_Moreau_(1852-1853).jpg"),
        title: "The Suitors",
        artist: "Gustave Moreau (1852–1853)",
        position: "50% 38%"
      }
    ]
  };

  var CLUSTER_TO_KEY = {
    "ithaca-cluster": "Ithaca",
    "pylos-cluster": "Pylos",
    "sparta-cluster": "Sparta",
    "pharos-cluster": "Proteus",
    "scheria-cluster": "Scheria",
    "cyclops-cluster": "Cyclops",
    "aeolia-cluster": "Aeolus",
    "telepylus-cluster": "Laestygonians",
    "aeaea-cluster": "Circe",
    "messina-strait-cluster": "Scylla&Charybdis",
    "thrinacia-cluster": "Thrinacia"
  };

  var ID_TO_KEY = {
    1: "Ogygia",
    16: "Troy",
    27: "Egypt",
    34: "Malea",
    39: "Elysium",
    54: "Olympus",
    58: "Cicones",
    59: "Lotus-Eaters",
    77: "Sirens",
    40: "Underworld",
    71: "Underworld",
    72: "Underworld",
    73: "Underworld",
    74: "Underworld",
    75: "Underworld",
    76: "Underworld",
    102: "Underworld",
    103: "Underworld",
    104: "Underworld",
    105: "Underworld",
    107: "Aeolus",
    108: "Aeolus",
    109: "Circe"
  };

  function getArtKeyForLocation(props) {
    if (!props) return null;
    if (ID_TO_KEY[props.id]) return ID_TO_KEY[props.id];
    if (props.clusterGroupId && CLUSTER_TO_KEY[props.clusterGroupId]) {
      return CLUSTER_TO_KEY[props.clusterGroupId];
    }
    return null;
  }

  function getArtForLocation(props) {
    var key = getArtKeyForLocation(props);
    return (key && ART_COLLECTIONS[key]) ? ART_COLLECTIONS[key] : [];
  }

  function hasArtForLocation(props) {
    return getArtForLocation(props).length > 0;
  }

  window.OdysseyAtlas.ArtCatalog = {
    collections: ART_COLLECTIONS,
    getArtKeyForLocation: getArtKeyForLocation,
    getArtForLocation: getArtForLocation,
    hasArtForLocation: hasArtForLocation
  };
})();
