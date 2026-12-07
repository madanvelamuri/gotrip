const AP_NELLORE = "https://spsnellore.ap.gov.in/eco-tourism/";
const AP_TIRUPATI = "https://tirupati.ap.gov.in/tourist-places/";
const KARNATAKA = "https://karnatakatourism.org/destinations/";
const TAMIL_NADU = "https://www.incredibleindia.gov.in/en/tamil-nadu";
const KERALA = "https://www.keralatourism.org/";

export const DESTINATION_REGIONS = [
  {
    name: "Nellore region", matches: ["nellore", "kavali", "sri potti sriramulu"],
    places: [
      { name: "Penchalakona Narasimha Swamy Temple", type: "Temple", location: "Penchalakona, Nellore district", description: "A revered Lord Narasimha shrine among the rocky hills of Penchalakona.", detailsUrl: AP_NELLORE, lat: 14.48, lng: 79.64 },
      { name: "Nellapattu Bird Sanctuary", type: "Nature & wildlife", location: "Nellore district", description: "A protected wetland and seasonal birdwatching stop for local waterbirds and wildlife.", detailsUrl: AP_NELLORE, lat: 13.82, lng: 80.07 },
      { name: "Talpagiri Ranganathaswamy Temple", type: "Temple", location: "Nellore city", description: "A historic Nellore temple dedicated to Lord Ranganatha, near the Penna River.", detailsUrl: "https://spsnellore.ap.gov.in/places-of-interest/", lat: 14.45, lng: 79.99 },
      { name: "Mypadu Beach", type: "Coast & nature", location: "Nellore district", description: "A coastal stop for sea views and a relaxed break; check local conditions before visiting.", detailsUrl: AP_NELLORE, lat: 14.68, lng: 80.07 }
    ]
  },
  {
    name: "Tirupati region", matches: ["tirupati", "tirumala", "sri kalahasti", "chittoor"],
    places: [
      { name: "Sri Venkateswara Temple", type: "Temple", location: "Tirumala, Tirupati district", description: "The famous hill shrine of Lord Venkateswara. Check TTD for current darshan, seva and accommodation information.", detailsUrl: "https://ttdevasthanams.ap.gov.in/", lat: 13.68, lng: 79.35 },
      { name: "Chandragiri Fort", type: "Heritage", location: "Chandragiri, near Tirupati", description: "A historic fort and palace complex connected with the region’s Vijayanagara-era heritage.", detailsUrl: AP_TIRUPATI, lat: 13.58, lng: 79.32 },
      { name: "Srikalahasteeswara Temple", type: "Temple", location: "Srikalahasti, Tirupati district", description: "A major Shiva shrine and spiritual stop in the Tirupati region.", detailsUrl: "https://www.incredibleindia.gov.in/en/andhra-pradesh/tirupati/srikalahasti-temple", lat: 13.75, lng: 79.70 },
      { name: "Talakona Waterfall", type: "Nature & outdoors", location: "Tirupati district", description: "A forest waterfall destination for travellers who want to add an outdoor stop.", detailsUrl: AP_TIRUPATI, lat: 13.80, lng: 79.21 }
    ]
  },
  {
    name: "Bengaluru region", matches: ["bengaluru", "bangalore"],
    places: [
      { name: "ISKCON Sri Radha Krishna Temple", type: "Temple", location: "Rajajinagar, Bengaluru", description: "A prominent Krishna temple known for its architecture and devotional atmosphere.", detailsUrl: "https://bengaluruurban.nic.in/en/tourism/religious-places/", lat: 13.01, lng: 77.55 },
      { name: "Lalbagh Botanical Garden", type: "Garden & nature", location: "Bengaluru", description: "A historic garden with glasshouse displays, mature trees and walking paths.", detailsUrl: "https://karnatakatourism.org/en/destinations/bengaluru/", lat: 12.95, lng: 77.59 },
      { name: "Bull Temple", type: "Temple", location: "Basavanagudi, Bengaluru", description: "A well-known Dravidian-style temple in Bengaluru’s old Basavanagudi neighbourhood.", detailsUrl: "https://karnatakatourism.org/en/attractions/bull-temple/", lat: 12.94, lng: 77.57 },
      { name: "Bengaluru Palace", type: "Heritage", location: "Vasanth Nagar, Bengaluru", description: "A landmark royal residence with distinctive towers, interiors and landscaped grounds.", detailsUrl: "https://bengaluruurban.nic.in/en/tourist-place/bangalore-palace/", lat: 12.998, lng: 77.592 }
    ]
  },
  {
    name: "Mysuru region", matches: ["mysuru", "mysore", "srirangapatna", "nanjangud"],
    places: [
      { name: "Mysuru Palace", type: "Heritage", location: "Mysuru, Karnataka", description: "A celebrated royal palace and one of Karnataka’s best-known heritage landmarks.", detailsUrl: KARNATAKA, lat: 12.305, lng: 76.655 },
      { name: "Chamundeshwari Temple", type: "Temple", location: "Chamundi Hills, Mysuru", description: "A prominent hilltop temple dedicated to Goddess Chamundeshwari, overlooking Mysuru.", detailsUrl: KARNATAKA, lat: 12.272, lng: 76.67 },
      { name: "Ranganathaswamy Temple", type: "Temple", location: "Srirangapatna, Karnataka", description: "An important Vaishnava temple in the historic island town of Srirangapatna.", detailsUrl: KARNATAKA, lat: 12.422, lng: 76.693 },
      { name: "Brindavan Gardens", type: "Garden & nature", location: "Krishna Raja Sagara, Karnataka", description: "Landscaped gardens beside the Krishna Raja Sagara dam, popular for evening visits.", detailsUrl: KARNATAKA, lat: 12.424, lng: 76.572 }
    ]
  },
  {
    name: "Western Karnataka", matches: ["coorg", "kodagu", "madikeri", "gokarna", "udupi", "mangaluru", "mangalore", "dandeli", "jog falls"],
    places: [
      { name: "Mahabaleshwar Temple", type: "Temple", location: "Gokarna, Karnataka", description: "A revered Shiva temple in the coastal pilgrimage town of Gokarna.", detailsUrl: KARNATAKA, lat: 14.543, lng: 74.318 },
      { name: "Om Beach", type: "Beach & nature", location: "Gokarna, Karnataka", description: "A scenic cove on the Arabian Sea, known for its distinctive shoreline.", detailsUrl: KARNATAKA, lat: 14.512, lng: 74.318 },
      { name: "Abbey Falls", type: "Nature & outdoors", location: "Madikeri, Kodagu", description: "A waterfall set amid the coffee-growing hills and greenery of Coorg.", detailsUrl: "https://karnatakatourism.org/destinations/coorg/", lat: 12.458, lng: 75.735 },
      { name: "Jog Falls", type: "Nature & outdoors", location: "Shivamogga district, Karnataka", description: "A major waterfall on the Sharavathi River, surrounded by the Western Ghats.", detailsUrl: KARNATAKA, lat: 14.229, lng: 74.813 },
      { name: "Udupi Sri Krishna Matha", type: "Temple", location: "Udupi, Karnataka", description: "A historic Krishna temple and monastery complex in the coastal town of Udupi.", detailsUrl: KARNATAKA, lat: 13.341, lng: 74.743 }
    ]
  },
  {
    name: "Hampi & heritage circuit", matches: ["hampi", "badami", "belur", "halebeedu", "hassan", "chikmagalur", "chikkamagaluru"],
    places: [
      { name: "Virupaksha Temple", type: "Temple", location: "Hampi, Karnataka", description: "An active temple within the celebrated Hampi heritage landscape.", detailsUrl: KARNATAKA, lat: 15.335, lng: 76.46 },
      { name: "Hampi Group of Monuments", type: "Heritage", location: "Hampi, Karnataka", description: "A vast historic landscape of temples, palaces and monuments recognized for its world heritage value.", detailsUrl: KARNATAKA, lat: 15.335, lng: 76.46 },
      { name: "Chennakeshava Temple", type: "Temple", location: "Belur, Karnataka", description: "A celebrated Hoysala-era temple known for its detailed stone architecture.", detailsUrl: KARNATAKA, lat: 13.163, lng: 75.867 },
      { name: "Badami Cave Temples", type: "Heritage", location: "Badami, Karnataka", description: "Rock-cut cave shrines and sculptures set into the sandstone cliffs of Badami.", detailsUrl: KARNATAKA, lat: 15.919, lng: 75.675 },
      { name: "Mullayanagiri", type: "Hill & nature", location: "Chikkamagaluru, Karnataka", description: "A popular highland viewpoint among the Western Ghats near Chikkamagaluru.", detailsUrl: KARNATAKA, lat: 13.39, lng: 75.723 }
    ]
  },
  {
    name: "Andhra & Telangana", matches: ["srisailam", "hyderabad", "vijayawada", "amaravati", "lep akshi", "lepakshi"],
    places: [
      { name: "Mallikarjuna Swamy Temple", type: "Temple", location: "Srisailam, Andhra Pradesh", description: "A major Shiva pilgrimage site in the Nallamala Hills; check temple information before travelling.", detailsUrl: "https://www.aptemples.ap.gov.in/", lat: 16.074, lng: 78.868 },
      { name: "Srisailam Dam & Nallamala Hills", type: "Nature & outdoors", location: "Srisailam, Andhra Pradesh", description: "A scenic reservoir and forested hill region along the Krishna River.", detailsUrl: "https://tourism.ap.gov.in/", lat: 16.083, lng: 78.9 },
      { name: "Kanaka Durga Temple", type: "Temple", location: "Vijayawada, Andhra Pradesh", description: "A prominent hill temple overlooking the Krishna River and Vijayawada.", detailsUrl: "https://tourism.ap.gov.in/", lat: 16.517, lng: 80.609 },
      { name: "Charminar", type: "Heritage", location: "Hyderabad, Telangana", description: "The iconic four-minaret monument at the historic heart of Hyderabad.", detailsUrl: "https://tourism.telangana.gov.in/", lat: 17.361, lng: 78.474 },
      { name: "Birla Mandir", type: "Temple", location: "Hyderabad, Telangana", description: "A hilltop temple overlooking central Hyderabad and Hussain Sagar.", detailsUrl: "https://tourism.telangana.gov.in/", lat: 17.406, lng: 78.469 },
      { name: "Veerabhadra Temple", type: "Temple & heritage", location: "Lepakshi, Andhra Pradesh", description: "A notable Vijayanagara-era temple complex with sculpted pillars and murals.", detailsUrl: "https://tourism.ap.gov.in/", lat: 13.803, lng: 77.608 }
    ]
  },
  {
    name: "Tamil Nadu", matches: ["chennai", "kanchipuram", "mah abali", "mamallapuram", "madurai", "rameswaram", "rameshwaram", "kanyakumari", "thanjavur", "tanjore", "ooty", "udhagamandalam", "coimbatore"],
    places: [
      { name: "Kapaleeshwarar Temple", type: "Temple", location: "Mylapore, Chennai", description: "A landmark Shiva temple in Mylapore, known for its towering gopuram and Tamil devotional heritage.", detailsUrl: TAMIL_NADU, lat: 13.034, lng: 80.27 },
      { name: "Marina Beach", type: "Beach & nature", location: "Chennai, Tamil Nadu", description: "A long urban beach along the Bay of Bengal and a familiar Chennai landmark.", detailsUrl: TAMIL_NADU, lat: 13.05, lng: 80.283 },
      { name: "Kamakshi Amman Temple", type: "Temple", location: "Kanchipuram, Tamil Nadu", description: "A renowned Goddess Kamakshi temple in the historic temple city of Kanchipuram.", detailsUrl: TAMIL_NADU, lat: 12.848, lng: 79.7 },
      { name: "Shore Temple", type: "Heritage", location: "Mamallapuram, Tamil Nadu", description: "A landmark Pallava-era stone temple beside the Bay of Bengal.", detailsUrl: TAMIL_NADU, lat: 12.617, lng: 80.199 },
      { name: "Meenakshi Amman Temple", type: "Temple", location: "Madurai, Tamil Nadu", description: "A celebrated historic temple complex dedicated to Goddess Meenakshi and Lord Sundareswarar.", detailsUrl: TAMIL_NADU, lat: 9.92, lng: 78.12 },
      { name: "Brihadeeswarar Temple", type: "Temple & heritage", location: "Thanjavur, Tamil Nadu", description: "A monumental Chola-era Shiva temple and a major architectural landmark.", detailsUrl: TAMIL_NADU, lat: 10.783, lng: 79.131 },
      { name: "Ramanathaswamy Temple", type: "Temple", location: "Rameswaram, Tamil Nadu", description: "A major pilgrimage temple known for its long pillared corridors and sacred island setting.", detailsUrl: TAMIL_NADU, lat: 9.288, lng: 79.318 },
      { name: "Vivekananda Rock Memorial", type: "Coast & heritage", location: "Kanniyakumari, Tamil Nadu", description: "A memorial on a rocky island off India’s southern tip, reached by ferry when operating.", detailsUrl: TAMIL_NADU, lat: 8.078, lng: 77.555 },
      { name: "Government Botanical Garden", type: "Garden & nature", location: "Ooty, Tamil Nadu", description: "A hillside garden in the Nilgiris with landscaped lawns and plant collections.", detailsUrl: TAMIL_NADU, lat: 11.411, lng: 76.704 },
      { name: "Adiyogi Shiva Statue", type: "Spiritual & culture", location: "Coimbatore, Tamil Nadu", description: "A well-known spiritual landmark at the foothills of the Velliangiri Mountains.", detailsUrl: TAMIL_NADU, lat: 10.99, lng: 76.737 }
    ]
  },
  {
    name: "Kerala", matches: ["kochi", "cochin", "munnar", "thekkady", "guruvayur", "wayanad", "alappuzha", "alleppey", "thiruvananthapuram", "trivandrum"],
    places: [
      { name: "Guruvayur Temple", type: "Temple", location: "Guruvayur, Kerala", description: "A major Krishna pilgrimage temple and one of Kerala’s best-known spiritual destinations.", detailsUrl: KERALA, lat: 10.594, lng: 76.04 },
      { name: "Fort Kochi", type: "Heritage & coast", location: "Kochi, Kerala", description: "A historic waterfront neighbourhood with colonial-era streets and the famous Chinese fishing nets.", detailsUrl: "https://www.keralatourism.org/campaigns/kerala365/kochi-ernakulam-kerala", lat: 9.966, lng: 76.242 },
      { name: "Munnar Tea Hills", type: "Hill & nature", location: "Munnar, Kerala", description: "A hill destination known for tea plantations, mountain scenery and forest walks.", detailsUrl: "https://www.keralatourism.org/munnar", lat: 10.089, lng: 77.059 },
      { name: "Periyar Tiger Reserve", type: "Nature & wildlife", location: "Thekkady, Kerala", description: "A forest and lake landscape known for wildlife experiences and guided nature activities.", detailsUrl: "https://www.keralatourism.org/", lat: 9.603, lng: 77.16 }
    ]
  }
];

export const DESTINATION_PLACES = DESTINATION_REGIONS.flatMap((region) =>
  region.places.map((place) => ({ ...place, region: region.name }))
);

const PICKUP_CITY_COORDINATES = [
  { names: ["bengaluru", "bangalore"], label: "Bengaluru", lat: 12.9716, lng: 77.5946 },
  { names: ["nellore"], label: "Nellore", lat: 14.4426, lng: 79.9865 },
  { names: ["kavali"], label: "Kavali", lat: 14.9132, lng: 79.9929 },
  { names: ["tirupati", "tirumala"], label: "Tirupati", lat: 13.6288, lng: 79.4192 },
  { names: ["mysuru", "mysore"], label: "Mysuru", lat: 12.2958, lng: 76.6394 },
  { names: ["hyderabad"], label: "Hyderabad", lat: 17.385, lng: 78.4867 },
  { names: ["chennai"], label: "Chennai", lat: 13.0827, lng: 80.2707 },
  { names: ["vijayawada"], label: "Vijayawada", lat: 16.5062, lng: 80.648 },
  { names: ["coimbatore"], label: "Coimbatore", lat: 11.0168, lng: 76.9558 },
  { names: ["madurai"], label: "Madurai", lat: 9.9252, lng: 78.1198 },
  { names: ["kochi", "cochin"], label: "Kochi", lat: 9.9312, lng: 76.2673 },
  { names: ["srisailam"], label: "Srisailam", lat: 16.074, lng: 78.868 }
];

export function getPickupCoordinates(value) {
  const query = String(value || "").toLowerCase();
  const coordinateMatch = query.match(/lat:\s*(-?\d+(?:\.\d+)?)[,\s]+(?:lng|lon):\s*(-?\d+(?:\.\d+)?)/i);
  if (coordinateMatch) return { lat: Number(coordinateMatch[1]), lng: Number(coordinateMatch[2]), label: "Saved pickup" };
  const city = PICKUP_CITY_COORDINATES.find((entry) => entry.names.some((name) => query.includes(name)));
  return city ? { lat: city.lat, lng: city.lng, label: city.label } : null;
}

export function getDistanceKmBetweenPoints(first, second) {
  if (!first || !second) return null;
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latDelta = radians(second.lat - first.lat);
  const lngDelta = radians(second.lng - first.lng);
  const a = Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) * Math.sin(lngDelta / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function getRoutePlaceSuggestions(origin, destination, via) {
  const originText = String(origin || "").toLowerCase();
  const destinationText = String(destination || "").toLowerCase();
  const viaText = String(via || "").toLowerCase();
  return DESTINATION_REGIONS
    .map((region) => ({
      region,
      score: region.matches.some((term) => destinationText.includes(term)) ? 0
        : region.matches.some((term) => viaText.includes(term)) ? 1
          : region.matches.some((term) => originText.includes(term)) ? 2 : 99
    }))
    .filter(({ score }) => score < 99)
    .sort((a, b) => a.score - b.score)
    .flatMap(({ region }) => region.places.slice(0, 2))
    .slice(0, 4);
}
