import type { AflTradePlayerMove } from './valueLineTradedOn';

const CLUB_IDS = {
  Adelaide: 'club:9ea1417013775c4b2dbf6efe71da578e1f65a2128875d94de8816e3842679d75',
  'Brisbane Lions': 'club:296b1076c318ffe2dbaf478a168b02b0bd4a127bfe2716be07587164f4569f71',
  Carlton: 'club:c082b1e82c2e14af5410476de835d1c7ba108425c7979ac09684934b6590243c',
  Collingwood: 'club:e5d4ea387d8d66b4b1c4551033a8f63217738113781a21e386c199a8db81b7ea',
  Essendon: 'club:03ea6c3840678732a0fee2f11064b9b832e28992663cd9eea90bc984b3b3e4f0',
  Fremantle: 'club:f3c165b2c8d0d8cf02efe8f65a6e558799c35b9b1c0368ba387183956ddb03a5',
  GWS: 'club:55caead08dc3efc8de67ce1b756a8e1a0fd1ffcb7aec6870b2f5fc43b07d2058',
  Geelong: 'club:d45f5af300fee7bd1f9683923c4bd14316d866c7ceb47c4caa7a2fa1f5c9785f',
  'Gold Coast': 'club:16920e6f372f57a1627aaa366e1b9224d1461323678c91f96288d9fd27f06602',
  Hawthorn: 'club:8eb9443debe03cce176ef83a295a74c0f51f5b4372b18cd999ea2f81d1bffdab',
  Melbourne: 'club:ba9906b559e844965574a0d5c0d33d15152bc71cd6cc14884d2b012b8d6f2841',
  'North Melbourne': 'club:c6a740e934e949e8bebc35d15a8e3db5f140e8032779f6a296aa852ba12bca78',
  'Port Adelaide': 'club:6bdebeaabe16cca0b6284cd1207d2e697f8242eefe0b0101fbafb08fb3a278ba',
  Richmond: 'club:4b85a7ef0bcd505d9ece530fc760b3187a7f92fa4757fcb962e8b1693782a8e1',
  'St Kilda': 'club:dd0997f3378b4f2feef3881423116b51969e49a5f64e9172e52785e362ab2891',
  Sydney: 'club:d54ac1363acf2667a18aac2c984fc49bcca65859d0b96de5e77b7b48bdf8ae4f',
  'West Coast': 'club:03f90615ac2773c1eea64155cd0f5db818a1394a3f9fe299764fac84687f5140',
  'Western Bulldogs': 'club:95e5dd85f2fe560a57e7c0f3e49676d9c496e7a5a991eb247cc5c1fe82b2762f',
} as const;
type ClubName = keyof typeof CLUB_IDS;

/** The AFL's published ins and outs for each off-season, by the season just played. */
const AFL_LIST_CHANGES = {
  2024: 'https://www.afl.com.au/news/1245422/ins-and-outs-every-clubs-full-list-changes-ahead-of-2025',
  2025: 'https://www.afl.com.au/news/1442429/ins-and-outs-your-clubs-list-changes-ahead-of-2026-afl-premiership-season',
  2026: 'https://www.afl.com.au/news/1628837/ins-and-outs-every-clubs-full-list-changes-ahead-of-2027',
} as const;

/** Sources for players the AFL's list changes leave out, or whose club announced it first. */
const OTHER_SOURCES: Readonly<Record<string, string>> = {
  'Nick Hind':
    'https://www.afl.com.au/news/1206879/ex-saint-nick-hind-father-son-recruit-tex-wanganeen-among-three-essendon-bombers-axed',
  'Sam Weideman': 'https://www.afl.com.au/news/1245764/bombers-delist-former-top-10-pick',
  'Steely Green': 'https://www.afl.com.au/news/retirements-and-delistings',
};

/** Who left which club, by the season he left after. Add him here. */
const LEFT: Readonly<
  Record<
    keyof typeof AFL_LIST_CHANGES,
    Partial<Record<ClubName, Readonly<Record<string, `player:${string}`>>>>
  >
> = {
  2024: {
    Adelaide: {
      'Lachlan Gollant': 'player:a314d0e9ba50cc3a31a77513e68144a594109564ba8108ebd6c9d49cf4fb2740',
    },
    Collingwood: {
      'Nathan Kreuger': 'player:c023dee83aca4772de42b57a4891abe5e58b6c96862ce15df09323b094d38389',
    },
    Essendon: {
      'Nick Hind': 'player:239d11702c6b88c097876dfe618c89dae2ca7e7e5add7843694351269d8f67b9',
      'Sam Weideman': 'player:b9b581e52b9329dcaa30b0e2b17e90e538f38420011fedc9144a59d59c1bb019',
    },
    Fremantle: {
      'Tom Emmett': 'player:d4685b5fb34af3d7ca2ebcbc0f1a84dae28182d761d37602b9a686d40b66e2d5',
    },
    Melbourne: {
      'Ben Brown': 'player:cb8c8f8c9486b2f2e5e738b63d1f619509ddc494c07bc759ee42d7d8c7a62e12',
      'Josh Schache': 'player:78caf1dd4e71c88d3567a7f4684ffde11cf9d0cbb15c52064d8d881b80edb69f',
      'Lachie Hunter': 'player:bb81e063b828832021499fdb5ce555d25bc50bd65b3a231fc76bc4dd871964c4',
    },
    'North Melbourne': {
      'Bigoa Nyuon': 'player:92f9c2966487e95fc70e0744433d7cada5fc302b2e5bec821889bb81806a3c00',
      'Charlie Lazzaro': 'player:f4ae3febd42a108034554865e07376c110d0ecdb6b85d911af119ffe33badbad',
      'Jaidyn Stephenson':
        'player:a453b6a5b5166814f0ea57d31d181e73c9d63ecfb67068e9d6f11b83d96cb4b5',
    },
    'West Coast': {
      'Alex Witherden': 'player:352a222ad8032da5a43096e7fe7c298df72148ca92386937f23f4a5ef7ac0ef1',
      'Luke Edwards': 'player:8621d3c9349dc261d39ef0408f6c47f2f088f8e66304786b10d674296b2d6046',
    },
    'Western Bulldogs': {
      'Alex Keath': 'player:79d4651ae92950fc040ca8fb0ae5e0035ee86279b02566afb3f08dfc44bc18a7',
      'Charlie Clarke': 'player:98b99bb21ab960d220f8c649a29dbd3f0fd09fdc30bc041edf058a7143e5c34c',
    },
  },
  2025: {
    Adelaide: {
      'Chris Burgess': 'player:6de6face79deaeacf6d2b990fc6ccb45cd2ad730b728e847c4688d2d825c7e2f',
    },
    'Brisbane Lions': {
      'Brandon Ryan': 'player:4ff1970dfc7bd21d0f03cc08fa566348baf99ad52663dca090982e2240c004a7',
    },
    Collingwood: {
      'Tom Mitchell': 'player:be2962d790df45b7bcbf189b33a5e5ab8c242e5632c52c43ae726cd2ded97718',
    },
    Essendon: {
      'Alwyn Davey': 'player:82ca45d5bf0ec1e1e7863f58f060858cfd79ddf92c73473c50e65c7fb1b1a9c5',
      'Luamon Lual': 'player:46af10501c682d658d9275682e4bdb2e9cbab403e03822a4014aed5974f8ca19',
    },
    Fremantle: {
      'James Aish': 'player:56895eb21494eeea2bcb47b335c170ed6f8860c81050ce636c3d74cd4a6dd457',
    },
    'Gold Coast': {
      'Tom Berry': 'player:2b916f89a46103751ad50d732ddc8c0af4b86d384dbaba035414f44b4970fe3e',
    },
    Hawthorn: {
      'Sam Frost': 'player:ae34a076f1c6cbfa0fa2430a96909975a45b0fcb7a56ffd5fb925df3ffe6c366',
      'Seamus Mitchell': 'player:5cb36e0e8504b892d1abd0fec2e1fda4935e9f54a7dc79419d9c31dc70e31545',
    },
    Melbourne: {
      'Jack Billings': 'player:90e15023e2f99e364f06a2377b253c5396f4f3476e62e492b4ae443293b4f6d0',
      'Tom Fullarton': 'player:2f52000e1ccf1bbebc4971b4a5e46fdeb9d91295c26b384d51fab68914757049',
    },
    'North Melbourne': {
      'Darcy Tucker': 'player:47d05d2d074242641f0684de59f2636f0311fa103ddf56b41983f9fd6c3d7935',
      'Eddie Ford': 'player:b74df9ee0ed3ed64e56887c30b8747bb788c5ae320241cfa797d6c28873c99f8',
      'Miller Bergman': 'player:1eaf67cbf7a5b4123753f66c02880822d19ddbec983638494e165b2373319a11',
    },
    'Port Adelaide': {
      'Dylan Williams': 'player:871cc85aa9af718da6c9d5b16c43feea5b974c4926a5f179edf389e17f21a2ac',
      'Jeremy Finlayson': 'player:9cb025e4d06150bfaa01810dacbb4c9153d76ae8cf4825cbc113c34bf2057009',
      'Rory Atkins': 'player:9e18dbd9a03bd674bbae854dcce7976e03d2dff1926f999b2b5608048f8c9e32',
      'Willie Rioli': 'player:8512ff67c1759841c924dc89c5bb75e2c968e5eaa149508bbe3b1337f9aa4638',
    },
    Richmond: {
      'Jacob Koschitzke': 'player:183cb709c778ac3e7ab4e1f137c35d4e1dc8a56b8698a556ed9f47e47245a5f8',
    },
    'St Kilda': {
      'Zak Jones': 'player:637d61d29b55c6af2e2783d3cbda51ffba258044dc39a8c8cfd828a7e5ec8fea',
    },
    Sydney: {
      'Aaron Francis': 'player:5a2397d4ac2cc5bc5f424dbb222a35c8acfa70f4f28083a463580ad03b413d7e',
      'Caleb Mitchell': 'player:be94d85fea68b4404a75a38f6c419b5b7f02a172ddfbe3cb88a0e484830abcdd',
    },
    'West Coast': {
      'Callum Jamieson': 'player:658a5d14f8f6912b7971113d72ad561949f9ea6918f339af471d9b8833171949',
    },
    'Western Bulldogs': {
      'James Harmes': 'player:ec0fc3545d5204cd7a52b7ddbb67135618fe435030403420ed30badcff767586',
    },
  },
  2026: {
    Carlton: {
      'Adam Saad': 'player:e41514c0a87036e84055ba2988f0ceda1da5f5a3413d62ef7d76644b14a46486',
      'Ben Camporeale': 'player:e372396df4fd495a2e764e2236ad013e2335c9e9dd410b82bf948a6165f7e14b',
      'Elijah Hollands': 'player:d42a3a67245bff132cf95d6591e9dde2d00d8e4f0550d54d1519b876ff3be2c7',
      'Lachie Fogarty': 'player:a582eebc4a91f74a6413dcba2d76bc287f4a180c5bd939b067b5ccb6e566c273',
      'Lewis Young': 'player:04be6536d182a39e758da04fdc6dbc74d0ddec4603db6df8ea830303daa753cb',
    },
    Collingwood: {
      'Bobby Hill': 'player:29f58e45efdbef8f623ddb3db1bdce76d9c4afc77fd278702d17262939952498',
    },
    Essendon: {
      'Kayle Gerreyn': 'player:a9da5b5faf44fa849f67eb21df1c1a1e8d2d482342ec8f6852f91e72b65f853e',
    },
    GWS: {
      'Conor Stone': 'player:468e2dfda3a3b59ee6261cc9b48990209f71a1a3cd808777156f308968c60307',
      'Jake Stringer': 'player:d1e0e0fb3cd027aeb321b9fd0b989b5a4fa35cb77c11ae142cd0a9749b9a6c07',
    },
    Geelong: {
      'George Stevens': 'player:cfe3831fde5f19902684d519185398f25afa6cbab23f5436ac45713bd98d3191',
      'Mitch Knevitt': 'player:3f220f9bf6235710cd77171dd7f520e9e1b8368740f62772ed187ac6221f2199',
    },
    'Gold Coast': {
      'Cooper Bell': 'player:88891ad1c928dc639ed6e3971983f48e7d76e1ae7c6349599294a2d98e4b825e',
    },
    Hawthorn: {
      'Cody Anderson': 'player:0f4f857a6fd3cd65fdde6354f6848245683aee8bcae6fb1bdacf69ce16ab1a7b',
      'Henry Hustwaite': 'player:77b6e83cf2c8b7078a7b1e661671170632722e7a0dfea5b6f1cb31ec4ce78b26',
    },
    Melbourne: {
      'Shane McAdam': 'player:4c9b989e8502c96800dfdfb86eaa33d6c39ff3badbc95f736cce0f74557ce775',
    },
    'North Melbourne': {
      'Callum Coleman-Jones':
        'player:801717fe65834d612353d34f4c1e937bd3f8e7a6aa94a696ecf458bef04f2598',
      'Cooper Harvey': 'player:1a5cc91c3a649df1803fa6906d05c23e08a4e7cd7b9a2539524dc818cce98077',
      'Zac Fisher': 'player:f277ddee20ce22eb8256ff5f047582f3fbe26abb92317dd2b04795af9a48a7a3',
    },
    'Port Adelaide': {
      'Ivan Soldo': 'player:3725555b65a7285158cea2d520d110600f8d70ac1f5c5c080644bb45268b210e',
      'Jackson Mead': 'player:0bc16c109118e702d02b22595620a43c62cda337be8b71961b646adad67cf98a',
      'Ollie Lord': 'player:cd79a8808d8b3b783b9ac7956d9e29b254eb409962a1e2af575a5915aba483dc',
      'Tom Anastasopoulos':
        'player:fc2611aeb7c5f0beb404774849fb192d227b8139e0bd61a07df93211f19022b3',
      'Will Brodie': 'player:f74e159d87355174b4f43829589cb06c46c455eb958ad31e247727522e25356f',
      'Will Lorenz': 'player:dc89c08d3b5ef7d7fb2d036ddff32d5955cf73a5110accd6720ac6d99c06f8b6',
    },
    Richmond: {
      'Kaleb Smith': 'player:3d8ed05bbb091b8840ecde5112beb31fdb67106f416156d33bca77c22cc3176f',
      'Liam Fawcett': 'player:bb34d0896d4a998586bb0816c4b4948ce708348377cfb54c66d5df2959bc307f',
      'Samson Ryan': 'player:11e5f5d6334deff4cdcdacbefb2f372530ac8c388a51e0539868eca5b892b4f6',
      'Steely Green': 'player:efd38ed557faf56e55149ddaa2c626d7bbe96d12a97c34d1e0c95fefd18d28be',
    },
    'St Kilda': {
      'Dougal Howard': 'player:07a0a284a837e8ec125a215c954c44590de5bbd2b6a6276e5da2e1af819ea254',
      'Paddy Dow': 'player:4967a5d7643e3bfbc6577556a23279915eef34189f0937869e5f0548bb982ef3',
      'Patrick Said': 'player:4c6bc4cd87912a9217b257dfd4743a84a1b8745da779f14c248109da4ffc831d',
    },
    Sydney: {
      'Taylor Adams': 'player:b0eadca4e42581c014d8712db8de2d7ae268d8b962ee11c5768945e588422ffe',
    },
    'West Coast': {
      'Clay Hall': 'player:01f834dfc847b8b53d766ab5e78eb95c3a8e993c7d8d31d6e17368448ffea26f',
      'Harvey Johnston': 'player:fe5da4fceb926ceefae535be875a90df6ed537ba89c0da08926377c447efdc37',
      'Matthew Owies': 'player:f9c448486b746452b2a227c21aa2b0a8b4d3a21025ede7830f74baab73c29e49',
      'Tyler Brockman': 'player:f66fd60bb8d7d3baab623acea825a210c72526ad4683634a2de7bff3bb831e4c',
    },
    'Western Bulldogs': {
      'Adam Treloar': 'player:d4b5318ab2781e51ceaee0a9ef4e94a399f05cce01a1e9dadfa1528f6d22f1aa',
      'Harvey Gallagher': 'player:6dd5bc9b3f7f3f77f0b9e65ee47dd7d11c6ce4356a9e6688a2c32a23a286957f',
      'Lachlan Smith': 'player:b332fd22515e7bf00d6c6b57e532df77144b6fd18d4fef394e12d8b98a2ceb30',
      'Nick Coffield': 'player:4c8d2f2512b0695dc1fdc6089eb2f1a723e9eda3e6c31a113a61ec2be4b59177',
    },
  },
};

/**
 * Players who were delisted by, or retired from, a club that had traded for or drafted them. The
 * outcomes database has no record of either, and the games show one only after three seasons without a
 * game, so until then his old club keeps what he was expected to add. Each one here is read like a
 * trade that moves him on: his stint closes at the end of that season, worth what he produced.
 *
 * Add a player only from the club's announcement or the AFL's list changes for that off-season, and only
 * if he never went back on that club's list for the next season.
 */
export const AFL_TRADE_REVIEWED_DELISTINGS: readonly (AflTradePlayerMove & {
  readonly player: string;
  readonly source: string;
})[] = Object.entries(LEFT).flatMap(([season, byClub]) =>
  Object.entries(byClub).flatMap(([club, players]) =>
    Object.entries(players).map(([player, playerId]) => ({
      player,
      playerId,
      fromClubId: CLUB_IDS[club as ClubName],
      tradeYear: Number(season),
      source:
        OTHER_SOURCES[player] ?? AFL_LIST_CHANGES[Number(season) as keyof typeof AFL_LIST_CHANGES],
    }))
  )
);
