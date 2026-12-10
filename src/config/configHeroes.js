// CapeSwap "Pick your heroes" (22 features, 24): the universes and characters a new member can
// tap after signing up, and later in account settings.
//
// Plain text only: names, no logos and no pictures.
//
// To change the list: edit the names below, save, and deploy.
// - "id" of a universe must be one of the Universe options in Sharetribe Console (Build >
//   Listings > Listing fields > Universe), because "Picked for you" searches by it.
// - A character is just a name. "Picked for you" searches listings for that name, so write it
//   the way sellers write it in their titles.
// - The universe's own name on the screen is the text HeroDrop.heroes.universe.<id>
//   (src/translations/en.json, or Console > Content > Marketplace texts). A new universe
//   needs that text too.
const configHeroes = {
  // How many universes and characters one member can pick in total.
  maxPicks: 12,

  universes: [
    {
      id: 'marvel',
      characters: [
        'Spider-Man',
        'Iron Man',
        'Captain America',
        'Thor',
        'Hulk',
        'Black Panther',
        'Wolverine',
        'Deadpool',
        'Venom',
        'Doctor Doom',
        'Scarlet Witch',
        'Storm',
      ],
    },
    {
      id: 'dc',
      characters: [
        'Batman',
        'Superman',
        'Wonder Woman',
        'The Flash',
        'Aquaman',
        'Green Lantern',
        'Harley Quinn',
        'The Joker',
        'Nightwing',
        'Catwoman',
      ],
    },
    {
      id: 'star-wars',
      characters: [
        'Darth Vader',
        'Luke Skywalker',
        'Grogu',
        'The Mandalorian',
        'Boba Fett',
        'Ahsoka Tano',
        'Obi-Wan Kenobi',
        'Yoda',
        'Princess Leia',
        'Han Solo',
      ],
    },
    {
      id: 'disney',
      characters: [
        'Mickey Mouse',
        'Minnie Mouse',
        'Stitch',
        'Elsa',
        'Simba',
        'Ariel',
        'Moana',
        'Winnie the Pooh',
      ],
    },
    {
      id: 'pixar',
      characters: [
        'Woody',
        'Buzz Lightyear',
        'Lightning McQueen',
        'WALL-E',
        'Nemo',
        'Mike Wazowski',
        'The Incredibles',
      ],
    },
    {
      id: 'harry-potter',
      characters: [
        'Harry Potter',
        'Hermione Granger',
        'Ron Weasley',
        'Dumbledore',
        'Severus Snape',
        'Hagrid',
        'Dobby',
        'Luna Lovegood',
      ],
    },
  ],
};

module.exports = configHeroes;
