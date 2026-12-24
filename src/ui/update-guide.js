// "Ask here" on the Specs page: tells you where and how to update each part of YOUR PC.
// It works offline. The answers are picked from your specs, and only official pages are linked.
(function () {
  const strip = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // NVIDIA's Windows driver "32.0.16.2140" is NVIDIA version 621.40
  function nvidiaVersion(v) {
    const p = String(v || '').split('.');
    if (p.length < 4) return null;
    const d = (p[2] + p[3].padStart(4, '0')).slice(-5);
    return `${d.slice(0, 3)}.${d.slice(3)}`;
  }

  // "NVIDIA GeForce RTX 5070" -> "RTX 50 Series", "GTX 1660" -> "GTX 16 Series"
  function nvidiaSeries(name) {
    const m = /(RTX|GTX)\s*(\d{2})(\d{2})/i.exec(name || '');
    // laptop chips have their own list on NVIDIA's page: "GeForce RTX 50 Series (Notebooks)"
    return m ? `${m[1].toUpperCase()} ${m[2]} Series${/laptop|notebook|max-q|mobile/i.test(name) ? ' (Notebooks)' : ''}` : 'your card\'s series';
  }
  const winName = (sp) => (/windows 10/i.test(sp.os?.name || '') ? 'Windows 10' : 'Windows 11');

  // Where each motherboard maker keeps its BIOS / driver downloads
  function boardSupport(maker, model) {
    const clean = String(model || '').replace(/\(.*?\)/g, '').trim();
    if (/micro-star|msi/i.test(maker)) return { name: 'MSI', url: `https://www.msi.com/Motherboard/${clean.replace(/\s+/g, '-')}/support`, flash: 'Restart → press DEL to enter the BIOS → "M-Flash" → choose the file.' };
    if (/asus/i.test(maker)) return { name: 'ASUS', url: 'https://www.asus.com/support/', flash: 'Restart → press DEL → "EZ Flash" (Tool menu) → choose the file. Search your board model on the ASUS page first.' };
    if (/gigabyte/i.test(maker)) return { name: 'Gigabyte', url: 'https://www.gigabyte.com/Support', flash: 'Restart → press DEL → "Q-Flash" → choose the file. Search your board model on the Gigabyte page first.' };
    if (/asrock/i.test(maker)) return { name: 'ASRock', url: 'https://www.asrock.com/support/index.asp', flash: 'Restart → press F2/DEL → "Instant Flash" → choose the file. Search your board model on the ASRock page first.' };
    return null;
  }

  // Laptops: drivers and BIOS come from the laptop maker, usually through its own app
  function laptopSupport(maker) {
    const m = String(maker || '');
    if (/dell|alienware/i.test(m)) return { name: 'Dell', app: 'Dell SupportAssist', url: 'https://www.dell.com/support/home/' };
    if (/hewlett|\bhp\b/i.test(m)) return { name: 'HP', app: 'HP Support Assistant', url: 'https://support.hp.com/drivers' };
    if (/lenovo/i.test(m)) return { name: 'Lenovo', app: 'Lenovo Vantage', url: 'https://pcsupport.lenovo.com/' };
    if (/asus/i.test(m)) return { name: 'ASUS', app: 'MyASUS', url: 'https://www.asus.com/support/' };
    if (/acer/i.test(m)) return { name: 'Acer', app: 'Acer Care Center', url: 'https://www.acer.com/support' };
    if (/micro-star|msi/i.test(m)) return { name: 'MSI', app: 'MSI Center', url: 'https://www.msi.com/support' };
    if (/razer/i.test(m)) return { name: 'Razer', app: 'Razer Synapse', url: 'https://mysupport.razer.com/' };
    if (/microsoft/i.test(m)) return { name: 'Microsoft Surface', app: 'Windows Update', url: 'https://support.microsoft.com/surface' };
    if (/samsung/i.test(m)) return { name: 'Samsung', app: 'Samsung Update', url: 'https://www.samsung.com/support/' };
    if (/gigabyte|aorus/i.test(m)) return { name: 'Gigabyte', app: 'GIGABYTE Control Center', url: 'https://www.gigabyte.com/Support' };
    return null;
  }

  function ssdTool(name) {
    const n = String(name);
    if (/samsung/i.test(n) && /ssd|evo|pro/i.test(n)) return { tool: 'Samsung Magician', url: 'https://semiconductor.samsung.com/consumer-storage/support/tools/', how: 'Open Samsung Magician → pick the drive → "Firmware" (or "Drive Details") → Update if a newer one is offered.' };
    if (/intel|ssdpe|solidigm/i.test(n)) return { tool: 'Solidigm Storage Tool', url: 'https://www.solidigm.com/support-page/drivers-downloads.html', how: 'Intel consumer SSDs are now supported by Solidigm. Install Solidigm Storage Tool → pick the drive → "Firmware Update".' };
    if (/\bwd|western|sandisk/i.test(n)) return { tool: 'WD Dashboard', url: 'https://support-en.wd.com/app/products/downloads/softwaredownloads', how: 'Install WD Dashboard → Tools → Firmware Update.' };
    if (/crucial|\bct\d|micron/i.test(n)) return { tool: 'Crucial Storage Executive', url: 'https://www.crucial.com/support/storage-executive', how: 'Install Crucial Storage Executive → Firmware Update.' };
    if (/kingston/i.test(n)) return { tool: 'Kingston SSD Manager', url: 'https://www.kingston.com/en/support/technical/ssdmanager', how: 'Install Kingston SSD Manager → Firmware → Update.' };
    if (/seagate|firecuda|barracuda/i.test(n)) return { tool: 'Seagate downloads', url: 'https://www.seagate.com/support/downloads/', how: 'Seagate SSDs get firmware through SeaTools / Seagate\'s download page — search your drive model.' };
    return null;
  }

  // The speed the RAM was made for. The part number says it surely on G.Skill (F4-3600C16…) and Corsair (CMK32GX4M2D3600C18);
  // for the rest only a Windows "speed" above the one in use counts: when both are the same, Windows may just not know more.
  function ramRated(m) {
    const p = String(m.part || '').trim();
    const x = /^F[45]-(\d{4,5})[CJ]\d/i.exec(p) || /^CM[A-Z0-9]*GX\dM\d[A-Z](\d{4})[CZ]\d/i.exec(p);
    if (x) return { v: +x[1], sure: true };
    return m.speed > m.configured + 100 ? { v: m.speed, sure: true } : { v: null, sure: false };
  }

  // RAM: no drivers. What can be changed is its speed (XMP / EXPO in the BIOS), and only on a desktop PC
  function ramTopic(sp) {
    const mods = (sp.ram?.modules || []).filter(Boolean), type = sp.ram?.type || '', laptop = !!sp.system?.laptop;
    const speeds = mods.map((m) => m.configured || 0), run = speeds.length && speeds.every((x) => x > 0) ? Math.min(...speeds) : null;
    const rates = mods.map(ramRated), rated = run && rates.every((r) => r.sure) ? Math.min(...rates.map((r) => r.v)) : null;
    const half = rated && Math.abs(run * 2 - rated) <= 20; // some boards give half the number: nothing sure to say
    const state = laptop || !rated || half ? null : run >= rated - 100 ? 'full' : 'slow';
    const same = mods.every((m) => m.sizeGB === mods[0].sizeGB);
    const what = mods.length ? `${same ? `${mods.length} × ${Math.round(mods[0].sizeGB)} GB` : mods.map((m) => `${Math.round(m.sizeGB)} GB`).join(' + ')}${type ? ' ' + type : ''}` : null;
    return {
      id: 'ram', title: 'Memory (RAM)', keys: [],
      words: ['ram', 'rams', 'ραμ', 'memory', 'μνημη', 'μνημης', 'μνημες', 'xmp', 'expo', 'docp', 'ddr3', 'ddr4', 'ddr5', 'dimm'],
      now: what ? `Your RAM: ${what}${run && !half ? `, running at ${run} MT/s` : ''}.${state === 'full' ? ' That is its full speed.' : state === 'slow' ? ` It is made for ${rated} MT/s.` : ''}` : null,
      steps: [
        'RAM has no drivers. There is nothing to download or keep up to date.',
        ...(laptop ? ['On a laptop its speed is set by the laptop maker. There is normally nothing to change.']
          : state === 'full' ? ['Its speed is already right, so there is nothing to turn on in the BIOS.']
          : [state === 'slow' ? 'To get its full speed: restart → press DEL or F2 to enter the BIOS → turn on "XMP" (some boards call it A-XMP, DOCP or EXPO) → save and exit.'
            : `Look at the speed on the box or the sticker of your RAM. If it is higher than ${run && !half ? `${run} MT/s` : 'the one in Task Manager → Performance → Memory'}: restart → press DEL or F2 to enter the BIOS → turn on "XMP" (some boards call it A-XMP, DOCP or EXPO) → save and exit.`,
            'If the PC is not stable after that, turn it off again in the same place.']),
        'Crashes or blue screens? Open Start, type "Windows Memory Diagnostic" and let it test the RAM. Save your work first: it restarts the PC.',
      ],
      links: [],
    };
  }

  // Builds the list of topics for this PC
  function topics(sp) {
    const out = [];
    // Every graphics card, the gaming one (NVIDIA / AMD) first. Laptops often have two:
    // the one built into the processor (Intel / AMD Radeon Graphics) and the gaming one (e.g. RTX 5050).
    const isIntegrated = (n) => /intel.*(uhd|iris|arc\(tm\) graphics|graphics)|radeon\(tm\) graphics$|radeon graphics$|amd radeon\(tm\) \d+m/i.test(n) && !/arc a\d|arc b\d/i.test(n);
    const gpus = [...new Map((sp.gpus || []).filter((g) => g.name && !/basic display|remote|virtual|parsec|meta/i.test(g.name)).map((g) => [g.name, g])).values()]
      .sort((a, b) => isIntegrated(a.name) - isIntegrated(b.name));
    gpus.forEach((gpu, i) => {
      const n = gpu.name || '';
      const id = i === 0 ? 'gpu' : `gpu-${i}`;
      const second = gpus.length > 1 && isIntegrated(n)
        ? 'This is the graphics built into your processor — Windows uses it for the desktop and to save battery; games run on your other card.' : null;
      const keys = ['gpu', 'graphics', 'video', 'card', 'καρτα', 'γραφικ', 'καρτα γραφικων', 'driver'];
      if (/nvidia|geforce|rtx|gtx/i.test(n)) {
        const v = nvidiaVersion(gpu.driver);
        out.push({
          id, title: `Graphics driver — ${n}`, keys: [...keys, 'nvidia', 'rtx', 'geforce'],
          now: v ? `You have NVIDIA driver ${v}${gpu.driverDate ? ` (from ${gpu.driverDate})` : ''}.` : null,
          steps: ['Open the NVIDIA App (install it from the link below if you don\'t have it).', 'Go to "Drivers" → it shows if a newer Game Ready driver exists → "Download" → "Install" (Express).',
            `Or download it yourself from NVIDIA's driver page: choose GeForce → ${nvidiaSeries(n)} → ${n.replace(/^NVIDIA\s+/i, '')} → ${winName(sp)}.`,
            ...(/laptop|notebook/i.test(n) ? ['Laptop: NVIDIA\'s own driver works fine for laptop cards. If the install refuses, get it from your laptop maker\'s support page instead (see "Laptop drivers & BIOS").'] : []),
            'Restart the PC after the install.'],
          links: [['NVIDIA App', 'https://www.nvidia.com/en-us/software/nvidia-app/'], ['NVIDIA driver download', 'https://www.nvidia.com/en-us/drivers/']],
        });
      } else if (/amd|radeon/i.test(n)) {
        out.push({ id, title: `Graphics driver — ${n}`, keys: [...keys, 'amd', 'radeon'], now: [second, gpu.driver ? `Your driver: ${gpu.driver}.` : null].filter(Boolean).join(' ') || null,
          steps: ['Open AMD Software: Adrenalin Edition → "Check for updates".', 'Or use AMD\'s auto-detect tool from the link below — it finds the right driver for both AMD cards and AMD processor graphics.'],
          links: [['AMD drivers', 'https://www.amd.com/en/support/download/drivers.html']] });
      } else if (/intel/i.test(n)) {
        out.push({ id, title: `Graphics driver — ${n}`, keys: [...keys, 'intel', 'iris', 'uhd'], now: [second, gpu.driver ? `Your driver: ${gpu.driver}.` : null].filter(Boolean).join(' ') || null,
          steps: ['Install Intel Driver & Support Assistant (link below) → it shows if a newer graphics driver exists → "Download" → "Install".',
            ...(sp.system?.laptop ? ['On some laptops Intel\'s installer says the driver must come from the laptop maker — then use the maker\'s app / support page (see "Laptop drivers & BIOS").'] : [])],
          links: [['Intel Driver & Support Assistant', 'https://www.intel.com/content/www/us/en/support/detect.html']] });
      }
    });

    for (const d of sp.drives || []) {
      const t = ssdTool(d.name);
      const isHdd = d.type === 'HDD' || (!/ssd|nvme/i.test(d.name) && d.bus === 'SATA' && !t);
      out.push({
        id: 'drive-' + d.name, title: `Drive — ${d.name}`, keys: ['ssd', 'drive', 'disk', 'nvme', 'firmware', 'storage', 'δισκ', 'σκληρ', d.name.toLowerCase().split(' ')[0], ...d.name.toLowerCase().split(' ')],
        now: `Firmware ${d.firmware || '?'}${d.driver ? ` · driver: ${d.driver}${/microsoft/i.test(d.driverBy || '') ? ' (built into Windows)' : ''}` : ''}.`,
        steps: isHdd
          ? ['Hard disks (HDD) almost never need updates. Nothing to do here.', 'Keep Windows updated — the drive driver is part of Windows.']
          : [
              t ? `Firmware: ${t.how}` : 'Firmware: look for the drive maker\'s SSD tool on their support page.',
              'Close games and big programs first, and don\'t turn the PC off during a firmware update.',
              'Driver: your drive uses the driver built into Windows (Microsoft). It is updated by Windows Update — the 2006 date is normal for built-in drivers.',
            ],
        links: t ? [[t.tool, t.url]] : [],
      });
    }

    const b = sp.board || {};
    const sys = sp.system || {};
    if (sys.laptop) {
      // Laptop: BIOS, chipset, Wi-Fi… all come from the laptop maker (their versions are made for that laptop)
      const ls = laptopSupport(sys.maker || b.maker);
      // exact name: Lenovo keeps the real name in "name" (the model field is a code like 83DG)
      const realName = sys.name && /[a-z]/i.test(sys.name) && sys.name !== sys.model ? sys.name : null;
      const exact = realName || sys.model;
      out.push({
        id: 'bios', title: `Laptop drivers & BIOS — ${[ls?.name || sys.maker, exact].filter(Boolean).join(' ')}`,
        keys: ['bios', 'laptop', 'λαπτοπ', 'φορητ', 'motherboard', 'chipset', 'driver', 'drivers', 'μητρικ', 'τσιπσετ', 'οδηγ'],
        now: [exact && `Your laptop: ${exact}${realName && sys.model ? ` (type ${sys.model})` : ''}${sys.sku ? ` · product number ${sys.sku}` : ''}.`,
          b.bios && `BIOS ${b.bios}${b.biosDate ? ` (from ${b.biosDate})` : ''}.`].filter(Boolean).join(' ') || null,
        steps: [
          `On a laptop, the BIOS and most drivers (chipset, Wi-Fi, audio, touchpad) should come from ${ls ? ls.name : 'the laptop maker'} — they are made for your exact model.`,
          ls ? `Easiest: open ${ls.app} (it is often already installed) → check for updates → install what it offers.` : 'Easiest: open the maker\'s support app if the laptop has one, and check for updates.',
          sys.serial
            ? `Or open ${ls ? ls.name + '\'s' : 'the maker\'s'} support page (link below) and type your serial number / Service Tag — it finds your exact laptop. You can see it on the Specs page → "This PC" → Show.`
            : `Or open ${ls ? ls.name + '\'s' : 'the maker\'s'} support page (link below) → search "${sys.sku || exact || 'your model'}" → Drivers & BIOS.`,
          'For a BIOS update: plug in the charger first and do NOT close the lid or turn it off while it updates.',
          'The graphics driver can still come from NVIDIA / AMD / Intel (see above), unless the laptop maker says otherwise.',
        ],
        links: ls ? [[`${ls.name} support page`, ls.url]] : [],
      });
    } else if (b.model) {
      const sup = boardSupport(b.maker, b.model);
      out.push({
        id: 'bios', title: `BIOS — ${b.model.replace(/\(.*?\)/, '').trim()}`, keys: ['bios', 'motherboard', 'board', 'uefi', 'μητρικ', 'μητρικη'],
        now: b.bios ? `You have BIOS ${b.bios}${b.biosDate ? ` (from ${b.biosDate})` : ''}.` : null,
        steps: [
          `Open your board's ${sup ? sup.name + ' ' : ''}support page${sup ? ' (link below)' : ' (on the motherboard maker\'s website)'} → "BIOS" downloads for your exact model, and compare the newest version with yours.`,
          'Update only if there is a newer one that fixes something you need (stability, new CPU support, security).',
          'Download it and unzip it onto an empty USB stick (FAT32).',
          `${sup ? sup.flash : 'Restart, enter the BIOS (usually DEL or F2) and use its built-in flash tool.'} Do NOT turn the PC off while it updates.`,
          'Your BIOS settings (fan curves, XMP for RAM) go back to default — write them down first.',
        ],
        links: sup ? [[`${sup.name} support page`, sup.url]] : [],
      });
    }

    // Chipset driver: AMD from AMD, Intel through Intel's assistant
    const cpuName = sp.cpu?.name || '';
    if (/amd|ryzen/i.test(cpuName)) {
      const chip = (/\b([XBA]\d{3}E?)\b/i.exec(b.model || '') || [])[1];
      const socket = /AM5/i.test(sp.cpu?.socket || '') ? 'AM5' : /AM4/i.test(sp.cpu?.socket || '') ? 'AM4' : 'your socket';
      out.push({
        id: 'chipset', title: 'AMD chipset driver', keys: ['chipset', 'amd', 'ryzen', 'cpu', 'επεξεργαστ', 'τσιπσετ'],
        now: chip ? `Your board uses the AMD ${chip.toUpperCase()} chipset (socket ${socket}).` : null,
        steps: [`On AMD's driver page choose: Chipsets → AMD Socket ${socket} → ${chip ? chip.toUpperCase() : 'your chipset'}.`, 'Download and run the installer, then restart.', 'It improves power saving and boost behaviour of your Ryzen CPU.'],
        links: [['AMD chipset drivers', 'https://www.amd.com/en/support/download/drivers.html']],
      });
    } else if (/intel/i.test(cpuName)) {
      out.push({
        id: 'chipset', title: 'Intel chipset driver', keys: ['chipset', 'intel', 'cpu', 'επεξεργαστ', 'τσιπσετ'], now: null,
        steps: ['Install Intel Driver & Support Assistant (link below) — it finds the right chipset driver for your PC.', 'Your motherboard maker\'s support page also has it, under "Drivers → Chipset".'],
        links: [['Intel Driver & Support Assistant', 'https://www.intel.com/content/www/us/en/support/detect.html']],
      });
    }

    out.push(ramTopic(sp));

    // Network: Intel and Realtek are the common ones
    const nets = (sp.network || []).filter((n) => !/bluetooth|virtual|vpn|hyper-v/i.test(n.name));
    if (nets.length) {
      const intel = nets.some((n) => /intel|killer/i.test(n.name));
      const realtek = nets.some((n) => /realtek/i.test(n.name));
      const links = [];
      if (intel) links.push(['Intel Driver & Support Assistant', 'https://www.intel.com/content/www/us/en/support/detect.html']);
      if (realtek) links.push(['Realtek network drivers', 'https://www.realtek.com/Download/List?cate_id=584']);
      out.push({
        id: 'network', title: 'Wi-Fi / Bluetooth / Ethernet', keys: ['wifi', 'wi-fi', 'network', 'internet', 'ethernet', 'bluetooth', 'lan', 'δικτυ', 'ιντερνετ'],
        now: nets.map((n) => n.name.replace(/\(R\)/g, '')).join(', ') + '.',
        steps: [
          ...(intel ? ['Intel: install Intel Driver & Support Assistant → it shows newer Wi-Fi, Bluetooth and Ethernet drivers → "Download all" → "Install all".'] : []),
          ...(realtek ? ['Realtek: download the driver for your chip from Realtek\'s page, or from your motherboard maker\'s support page ("LAN" drivers).'] : []),
          ...(!intel && !realtek ? ['Look on your motherboard maker\'s support page under "LAN" / "Wireless" drivers, or let Windows Update find them.'] : []),
        ],
        links,
      });
    }

    // Corsair: only if this PC has Corsair parts
    const corsairRam = (sp.ram?.modules || []).some((m) => /^CM/.test(m.part || ''));
    if (corsairRam || sp.corsairUsb) {
      out.push({
        id: 'corsair', title: 'Corsair (iCUE devices)', keys: ['corsair', 'icue', 'aio', 'pump', 'rgb', 'αντλια', 'ψυξη'], words: corsairRam ? ['ram', 'ραμ', 'μνημη', 'μνημης'] : [],
        now: [corsairRam && 'Your RAM is Corsair', sp.corsairUsb && 'Corsair USB devices are plugged in'].filter(Boolean).join('; ') + '.',
        steps: ['Open iCUE → Settings → "Check for updates" (updates iCUE itself).', 'In iCUE, open each device (pump, hub, RAM, keyboard…) → "Device Settings" → "Update" firmware if offered.'],
        links: [['Corsair iCUE', 'https://www.corsair.com/us/en/s/downloads']],
      });
    }

    out.push({
      id: 'windows', title: 'Windows updates', keys: ['windows', 'παραθυρα', 'βινοτουζ'],
      now: sp.os ? `${[sp.os.name, sp.os.version].filter(Boolean).join(' ')}${sp.os.build ? ` (build ${sp.os.build})` : ''}.` : null,
      steps: ['Settings → Windows Update → "Check for updates".', 'Also open "Advanced options" → "Optional updates" → "Driver updates" — Windows lists extra drivers there.'],
      links: [['Open Windows Update', 'ms-settings:windowsupdate']],
    });
    return out;
  }

  // Finds the best topics for a question (English or Greek)
  function ask(question, list) {
    const q = strip(question);
    if (!q.trim()) return [];
    // (words count only when they stand alone: "ram" is not "program" or "vram")
    const qw = new Set(q.replace(/(video|graphics) memory/g, ' ').split(/[^\p{L}\p{N}]+/u)), hit = (t) => (t.words || []).filter((w) => qw.has(w)).length;
    // "driver for my RAM" is about the RAM: a part found only by the word "driver" is not an answer then
    const aboutRam = list.some((t) => t.id === 'ram' && hit(t)), LOOSE = ['driver', 'drivers', 'drive', 'οδηγ'];
    const scored = list.map((t) => ({ t, score: t.keys.reduce((s, k) => s + (q.includes(strip(k)) && !(aboutRam && LOOSE.includes(k)) ? k.length : 0), 0) + hit(t) * (t.id === 'ram' ? 10 : 5) }));
    const best = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
    return best.length ? best.slice(0, 3).map((x) => x.t) : [];
  }

  window.UpdateGuide = { topics, ask, nvidiaVersion };
})();
