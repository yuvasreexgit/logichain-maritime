// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title  EBLRegistry — Electronic Bills of Lading for LogiChain AI (Maritime Edition)
 * @notice Each eBL is a unique, non-fungible title document (token) for cargo at sea.
 *         - The *document hash* anchors the B/L contents (cargo, parties, ports) so any
 *           off-chain tampering is detectable.
 *         - *Custody events* (gate-in, loaded, discharged, customs ...) form an
 *           append-only, tamper-evident audit trail.
 *         - *Title transfer* models endorsement of the B/L: only the current holder
 *           can transfer ownership (e.g. shipper → bank → consignee).
 *         - On delivery the holder *surrenders* the eBL, which then becomes immutable.
 */
contract EBLRegistry {
    // Shipment lifecycle (index matches the backend status list)
    uint8 public constant BOOKED = 0;
    uint8 public constant GATE_IN = 1;
    uint8 public constant LOADED = 2;
    uint8 public constant IN_TRANSIT = 3;
    uint8 public constant TRANSSHIPMENT = 4;
    uint8 public constant DISCHARGED = 5;
    uint8 public constant CUSTOMS_CLEARED = 6;
    uint8 public constant DELIVERED = 7;

    struct Ebl {
        string eblNumber;
        bytes32 docHash;
        address issuer;
        address holder;
        uint8 status;
        uint64 issuedAt;
        bool surrendered;
        bool exists;
    }

    struct CustodyEvent {
        uint8 status;
        bytes32 dataHash;
        address actor;
        uint64 timestamp;
        string location;
    }

    address public admin;
    uint256 public totalIssued;

    mapping(address => bool) public participants;      // permissioned network members
    mapping(address => string) public participantName;
    mapping(uint256 => Ebl) private _ebls;
    mapping(uint256 => CustodyEvent[]) private _custody;
    mapping(bytes32 => uint256) public tokenByNumber;  // keccak(eblNumber) => tokenId

    event ParticipantRegistered(address indexed account, string name, bool active);
    event EblIssued(uint256 indexed tokenId, string eblNumber, bytes32 docHash, address indexed issuer, address indexed holder);
    event CustodyRecorded(uint256 indexed tokenId, uint256 index, uint8 status, bytes32 dataHash, address indexed actor, string location);
    event TitleTransferred(uint256 indexed tokenId, address indexed from, address indexed to);
    event EblSurrendered(uint256 indexed tokenId, address indexed by);

    error NotAdmin();
    error NotParticipant();
    error NotHolder();
    error UnknownEbl();
    error DuplicateEbl();
    error EblClosed();
    error InvalidStatus();
    error ZeroAddress();

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    modifier onlyParticipant() {
        if (!participants[msg.sender] && msg.sender != admin) revert NotParticipant();
        _;
    }

    modifier live(uint256 tokenId) {
        if (!_ebls[tokenId].exists) revert UnknownEbl();
        if (_ebls[tokenId].surrendered) revert EblClosed();
        _;
    }

    constructor() {
        admin = msg.sender;
        participants[msg.sender] = true;
        participantName[msg.sender] = "LogiChain Ops";
        emit ParticipantRegistered(msg.sender, "LogiChain Ops", true);
    }

    // ----------------------------------------------------------------- admin
    function registerParticipant(address account, string calldata name, bool active) external onlyAdmin {
        participants[account] = active;
        participantName[account] = name;
        emit ParticipantRegistered(account, name, active);
    }

    // ------------------------------------------------------------------ eBL
    function issue(string calldata eblNumber, bytes32 docHash, address holder)
        external
        onlyParticipant
        returns (uint256 tokenId)
    {
        bytes32 key = keccak256(bytes(eblNumber));
        if (tokenByNumber[key] != 0) revert DuplicateEbl();
        tokenId = ++totalIssued;
        _ebls[tokenId] = Ebl(eblNumber, docHash, msg.sender, holder, BOOKED, uint64(block.timestamp), false, true);
        tokenByNumber[key] = tokenId;
        emit EblIssued(tokenId, eblNumber, docHash, msg.sender, holder);
    }

    function recordEvent(uint256 tokenId, uint8 status, bytes32 dataHash, string calldata location)
        external
        onlyParticipant
        live(tokenId)
        returns (uint256 index)
    {
        if (status > DELIVERED) revert InvalidStatus();
        // Custody only moves forward; the one exception is leaving a transshipment port (4 -> 3).
        uint8 cur = _ebls[tokenId].status;
        if (status < cur && !(cur == TRANSSHIPMENT && status == IN_TRANSIT)) revert InvalidStatus();
        _custody[tokenId].push(CustodyEvent(status, dataHash, msg.sender, uint64(block.timestamp), location));
        _ebls[tokenId].status = status;
        index = _custody[tokenId].length - 1;
        emit CustodyRecorded(tokenId, index, status, dataHash, msg.sender, location);
    }

    function transferTitle(uint256 tokenId, address to) external live(tokenId) {
        Ebl storage e = _ebls[tokenId];
        if (msg.sender != e.holder && msg.sender != admin) revert NotHolder();
        if (to == address(0)) revert ZeroAddress();   // title sent to 0x0 would be lost forever
        address from = e.holder;
        e.holder = to;
        emit TitleTransferred(tokenId, from, to);
    }

    function surrender(uint256 tokenId) external live(tokenId) {
        Ebl storage e = _ebls[tokenId];
        if (msg.sender != e.holder && msg.sender != admin) revert NotHolder();
        e.surrendered = true;
        emit EblSurrendered(tokenId, msg.sender);
    }

    // ---------------------------------------------------------------- views
    function getEbl(uint256 tokenId)
        external
        view
        returns (string memory eblNumber, bytes32 docHash, address issuer, address holder, uint8 status,
                 uint64 issuedAt, bool surrendered, uint256 eventCount)
    {
        Ebl storage e = _ebls[tokenId];
        if (!e.exists) revert UnknownEbl();
        return (e.eblNumber, e.docHash, e.issuer, e.holder, e.status, e.issuedAt, e.surrendered, _custody[tokenId].length);
    }

    function custodyEventAt(uint256 tokenId, uint256 index)
        external
        view
        returns (uint8 status, bytes32 dataHash, address actor, uint64 timestamp, string memory location)
    {
        CustodyEvent storage c = _custody[tokenId][index];
        return (c.status, c.dataHash, c.actor, c.timestamp, c.location);
    }

    function verifyDocument(uint256 tokenId, bytes32 docHash) external view returns (bool) {
        return _ebls[tokenId].exists && _ebls[tokenId].docHash == docHash;
    }
}
