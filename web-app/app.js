(() => {
    const bluetoothServiceIds = [
        'device_information',
        'battery_service',
        '000018f0-0000-1000-8000-00805f9b34fb',
        '0000ffe0-0000-1000-8000-00805f9b34fb',
    ];
    const deviceInfoFields = {
        '00002a23-0000-1000-8000-00805f9b34fb': 'System ID',
        '00002a24-0000-1000-8000-00805f9b34fb': 'Model number',
        '00002a25-0000-1000-8000-00805f9b34fb': 'Serial number',
        '00002a26-0000-1000-8000-00805f9b34fb': 'Firmware revision',
        '00002a27-0000-1000-8000-00805f9b34fb': 'Hardware revision',
        '00002a28-0000-1000-8000-00805f9b34fb': 'Software revision',
        '00002a29-0000-1000-8000-00805f9b34fb': 'Manufacturer',
    };

    const barcodeInput = document.querySelector('#barcode-value');
    const barcodeControls = document.querySelector('#barcode-controls');
    const imageControls = document.querySelector('#image-controls');
    const imageInput = document.querySelector('#label-image');
    const imageName = document.querySelector('#image-name');
    const imageSize = document.querySelector('#image-size');
    const selectedImage = document.querySelector('#selected-image');
    const imageZoom = document.querySelector('#image-zoom');
    const zoomValue = document.querySelector('#zoom-value');
    const dragHint = document.querySelector('#drag-hint');
    const imageUploadPrompt = document.querySelector('#image-upload-prompt');
    const sampleImageButton = document.querySelector('#sample-image');
    const contentTypeBadge = document.querySelector('#content-type-badge');
    const barcodeModeButton = document.querySelector('#barcode-mode');
    const imageModeButton = document.querySelector('#image-mode');
    const copiesInput = document.querySelector('#copies');
    const LABEL_WIDTH_MM = 50;
    const LABEL_HEIGHT_MM = 30;
    const LABEL_DPI = 203;
    const LABEL_PADDING_DOTS = Math.round(2 * LABEL_DPI / 25.4);
    const BARCODE_CAPTION_FONT_SIZE = Math.round(0.13 * LABEL_DPI);
    const nativePrinterBridge = window.MilvoPrinter || null;
    const labelWidthPx = Math.round(LABEL_WIDTH_MM / 25.4 * LABEL_DPI);
    const labelHeightPx = Math.round(LABEL_HEIGHT_MM / 25.4 * LABEL_DPI);
    const labelCanvas = document.querySelector('#label-canvas');
    labelCanvas.width = labelWidthPx;
    labelCanvas.height = labelHeightPx;
    const labelContext = labelCanvas.getContext('2d', { alpha: false, willReadFrequently: true });
    const downloadLabelButton = document.querySelector('#download-label');
    const printLabelButton = document.querySelector('#print-label');
    const printTextTestButton = document.querySelector('#print-text-test');
    const printTextTestHint = document.querySelector('#print-text-test-hint');
    const printButtonTooltip = document.querySelector('#print-button-tooltip');
    const printHint = document.querySelector('#print-hint');
    const connectionStatus = document.querySelector('#connection-status');
    const connectionStatusText = document.querySelector('#connection-status-text');
    const printerName = document.querySelector('#printer-name');
    const connectionMessage = document.querySelector('#connection-message');
    const connectButton = document.querySelector('#connect-button');
    const connectButtonText = document.querySelector('#connect-button-text');
    const disconnectButton = document.querySelector('#disconnect-button');
    const browserNotice = document.querySelector('#browser-notice');
    const serviceResults = document.querySelector('#service-results');
    const serviceList = document.querySelector('#service-list');
    const nextStepMessage = document.querySelector('#next-step-message');

    let activeDevice = null;
    let printerWriteCharacteristic = null;
    let isPrinting = false;
    let contentMode = 'barcode';
    let importedImage = null;
    let importedImageUrl = null;
    let imageLoadToken = 0;
    let imageZoomValue = 1;
    let imageOffsetX = 0;
    let imageOffsetY = 0;
    let dragPointer = null;
    const code128Patterns = [
        11011001100, 11001101100, 11001100110, 10010011000, 10010001100, 10001001100, 10011001000,
        10011000100, 10001100100, 11001001000, 11001000100, 11000100100, 10110011100, 10011011100,
        10011001110, 10111001100, 10011101100, 10011100110, 11001110010, 11001011100, 11001001110,
        11011100100, 11001110100, 11101101110, 11101001100, 11100101100, 11100100110, 11101100100,
        11100110100, 11100110010, 11011011000, 11011000110, 11000110110, 10100011000, 10001011000,
        10001000110, 10110001000, 10001101000, 10001100010, 11010001000, 11000101000, 11000100010,
        10110111000, 10110001110, 10001101110, 10111011000, 10111000110, 10001110110, 11101110110,
        11010001110, 11000101110, 11011101000, 11011100010, 11011101110, 11101011000, 11101000110,
        11100010110, 11101101000, 11101100010, 11100011010, 11101111010, 11001000010, 11110001010,
        10100110000, 10100001100, 10010110000, 10010000110, 10000101100, 10000100110, 10110010000,
        10110000100, 10011010000, 10011000010, 10000110100, 10000110010, 11000010010, 11001010000,
        11110111010, 11000010100, 10001111010, 10100111100, 10010111100, 10010011110, 10111100100,
        10011110100, 10011110010, 11110100100, 11110010100, 11110010010, 11011011110, 11011110110,
        11110110110, 10101111000, 10100011110, 10001011110, 10111101000, 10111100010, 11110101000,
        11110100010, 10111011110, 10111101110, 11101011110, 11110101110, 11010000100, 11010010000,
        11010011100,
    ];
    const startCodeB = 104;
    const stopPattern = '1100011101011';

    const encodeCode128B = (value) => {
        if (!value) return null;
        const codes = [startCodeB];
        for (const character of value) {
            const code = character.charCodeAt(0);
            if (code < 32 || code > 126) return null;
            codes.push(code - 32);
        }

        const checksum = codes.reduce((sum, code, index) => sum + code * index, 0) % 103;
        codes.push(checksum);
        return codes.map((code) => code128Patterns[code].toString().padStart(11, '0')).join('') + stopPattern;
    };

    const getBarcodeLayout = (value) => {
        const pattern = encodeCode128B(value);
        if (!pattern) return null;
        const textBlock = BARCODE_CAPTION_FONT_SIZE + Math.round(0.03 * LABEL_DPI);
        const maxSequenceLength = labelWidthPx - LABEL_PADDING_DOTS * 2;
        const moduleSize = Math.max(1, Math.floor((maxSequenceLength / pattern.length) * 0.9));
        const sequenceLength = pattern.length * moduleSize;
        const barcodeHeight = (labelHeightPx - LABEL_PADDING_DOTS * 2 - textBlock) * 0.9;
        const x = Math.round((labelWidthPx - sequenceLength) / 2);
        const y = LABEL_PADDING_DOTS;
        return { pattern, moduleSize, sequenceLength, barcodeHeight, x, y };
    };

    const createTsplBitmapJob = (copies) => {
        const rowBytes = Math.ceil(labelCanvas.width / 8);
        const raster = new Uint8Array(rowBytes * labelCanvas.height);
        const pixels = labelContext.getImageData(0, 0, labelCanvas.width, labelCanvas.height).data;

        for (let y = 0; y < labelCanvas.height; y += 1) {
            for (let x = 0; x < labelCanvas.width; x += 1) {
                const pixel = (y * labelCanvas.width + x) * 4;
                const luminance = Math.round(
                    (pixels[pixel] * 299 + pixels[pixel + 1] * 587 + pixels[pixel + 2] * 114) / 1000,
                );
                if (luminance >= 160) {
                    raster[y * rowBytes + Math.floor(x / 8)] |= 0x80 >>> (x % 8);
                }
            }
        }

        const encoder = new TextEncoder();
        const parts = [
            encoder.encode([
                `SIZE ${LABEL_WIDTH_MM} mm,${LABEL_HEIGHT_MM} mm`,
                'GAP 2 mm,0 mm',
                'CLS',
                'SET CUTTER OFF',
                '',
            ].join('\r\n')),
        ];
        for (let firstRow = 0; firstRow < labelCanvas.height; firstRow += 30) {
            const rows = Math.min(30, labelCanvas.height - firstRow);
            parts.push(encoder.encode(`BITMAP 0,${firstRow},${rowBytes},${rows},0,`));
            const start = firstRow * rowBytes;
            parts.push(raster.subarray(start, start + rows * rowBytes));
            parts.push(encoder.encode('\r\n'));
        }
        parts.push(encoder.encode(`\r\nPRINT 1,${copies}\r\n`));

        const jobLength = parts.reduce((length, part) => length + part.length, 0);
        const job = new Uint8Array(jobLength);
        let offset = 0;
        for (const part of parts) {
            job.set(part, offset);
            offset += part.length;
        }
        return job;
    };

    const writeBleJob = async (job) => {
        if (!printerWriteCharacteristic) throw new Error('Connect to the printer before printing.');
        const characteristic = printerWriteCharacteristic;
        const supportsResponse = characteristic.properties.write && characteristic.writeValueWithResponse;
        const supportsNoResponse = characteristic.properties.writeWithoutResponse && characteristic.writeValueWithoutResponse;
        if (!supportsResponse && !supportsNoResponse) {
            throw new Error('The printer characteristic does not support writing.');
        }
        const chunkSize = Number.isSafeInteger(characteristic.maxWriteValueLength)
            ? characteristic.maxWriteValueLength
            : 20;
        if (chunkSize < 1) throw new Error('The printer reported an invalid Bluetooth write limit.');

        for (let offset = 0; offset < job.length; offset += chunkSize) {
            const chunk = job.subarray(offset, Math.min(offset + chunkSize, job.length));
            if (supportsResponse) {
                await characteristic.writeValueWithResponse(chunk);
            } else {
                await characteristic.writeValueWithoutResponse(chunk);
                if (offset + chunkSize < job.length) {
                    await new Promise((resolve) => window.setTimeout(resolve, 15));
                }
            }
        }
    };

    const drawLabel = () => {
        const width = labelCanvas.width;
        const height = labelCanvas.height;
        labelContext.fillStyle = '#ffffff';
        labelContext.fillRect(0, 0, width, height);
        labelContext.textAlign = 'center';
        labelContext.textBaseline = 'alphabetic';

        if (contentMode === 'image') {
            contentTypeBadge.textContent = 'IMAGE';
            imageUploadPrompt.hidden = Boolean(importedImage);
            if (!importedImage) {
                downloadLabelButton.disabled = true;
                labelCanvas.setAttribute('aria-label', '50 by 30 millimeter label preview; no image selected');
                setPrintAvailability();
                return;
            }

            const imageNaturalWidth = importedImage.naturalWidth || importedImage.width;
            const imageNaturalHeight = importedImage.naturalHeight || importedImage.height;
            const contentWidth = width - LABEL_PADDING_DOTS * 2;
            const contentHeight = height - LABEL_PADDING_DOTS * 2;
            const baseScale = Math.max(contentWidth / imageNaturalWidth, contentHeight / imageNaturalHeight);
            const scale = baseScale * imageZoomValue;
            const imageWidth = imageNaturalWidth * scale;
            const imageHeight = imageNaturalHeight * scale;
            const maxOffsetX = Math.max(0, (imageWidth - contentWidth) / 2);
            const maxOffsetY = Math.max(0, (imageHeight - contentHeight) / 2);
            imageOffsetX = Math.max(-maxOffsetX, Math.min(maxOffsetX, imageOffsetX));
            imageOffsetY = Math.max(-maxOffsetY, Math.min(maxOffsetY, imageOffsetY));
            labelContext.imageSmoothingEnabled = true;
            labelContext.imageSmoothingQuality = 'high';
            labelContext.save();
            labelContext.beginPath();
            labelContext.rect(LABEL_PADDING_DOTS, LABEL_PADDING_DOTS, contentWidth, contentHeight);
            labelContext.clip();
            labelContext.drawImage(
                importedImage,
                LABEL_PADDING_DOTS + (contentWidth - imageWidth) / 2 + imageOffsetX,
                LABEL_PADDING_DOTS + (contentHeight - imageHeight) / 2 + imageOffsetY,
                imageWidth,
                imageHeight,
            );
            labelContext.restore();
            downloadLabelButton.disabled = false;
            labelCanvas.setAttribute('aria-label', `50 by 30 millimeter image label preview for ${imageName.textContent}`);
            setPrintAvailability();
            return;
        }

        imageUploadPrompt.hidden = true;
        contentTypeBadge.textContent = 'CODE 128';

        const value = barcodeInput.value;
        const layout = getBarcodeLayout(value);
        if (!layout) {
            labelContext.fillStyle = '#718096';
            labelContext.textBaseline = 'middle';
            labelContext.font = '600 28px Arial, sans-serif';
            labelContext.fillText(
                value === '' ? 'Enter a value to create a barcode' : 'Enter printable ASCII characters',
                width / 2,
                height / 2,
            );
            downloadLabelButton.disabled = true;
            labelCanvas.setAttribute('aria-label', '50 by 30 millimeter label preview; enter a valid barcode value');
            setPrintAvailability();
            return;
        }

        labelContext.fillStyle = '#000000';
        for (let index = 0; index < layout.pattern.length; index += 1) {
            if (layout.pattern[index] === '1') {
                labelContext.fillRect(
                    layout.x + index * layout.moduleSize,
                    layout.y,
                    layout.moduleSize,
                    layout.barcodeHeight,
                );
            }
        }

        labelContext.fillStyle = '#17233b';
        labelContext.save();
        const captionGap = Math.round(0.01 * LABEL_DPI);
        labelContext.translate(
            width / 2,
            layout.y + layout.barcodeHeight + captionGap + BARCODE_CAPTION_FONT_SIZE,
        );
        labelContext.textAlign = 'center';
        labelContext.textBaseline = 'bottom';
        labelContext.font = `600 ${BARCODE_CAPTION_FONT_SIZE}px Arial, sans-serif`;
        labelContext.fillText(value, 0, 0, width - LABEL_PADDING_DOTS * 2);
        labelContext.restore();
        downloadLabelButton.disabled = false;
        labelCanvas.setAttribute('aria-label', `50 by 30 millimeter Code 128 barcode label for ${value}`);
        setPrintAvailability();
    };

    const setPrintAvailability = () => {
        const isValidBarcode = Boolean(encodeCode128B(barcodeInput.value))
            && !barcodeInput.value.includes('"');
        const isPrinterConnected = nativePrinterBridge
            ? Boolean(nativePrinterBridge.isConnected())
            : Boolean(printerWriteCharacteristic);
        const hasContent = contentMode === 'barcode' ? isValidBarcode : Boolean(importedImage);
        const copies = Number(copiesInput.value);
        const validCopies = Number.isSafeInteger(copies) && copies >= 1 && copies <= 100;
        let message = '';
        if (isPrinting) {
            message = 'A print transfer is already in progress.';
        } else if (!hasContent) {
            message = contentMode === 'image' ? 'Import an image before printing.' : 'Enter a valid barcode before printing.';
        } else if (!isPrinterConnected) {
            message = 'Connect to the printer before printing.';
        } else if (!validCopies) {
            message = 'Enter a whole number of copies from 1 to 100.';
        } else if (!isValidBarcode && contentMode !== 'image') {
            message = 'Enter a valid barcode before printing.';
        }
        printLabelButton.disabled = isPrinting || !isPrinterConnected || !hasContent || !validCopies;
        printTextTestButton.disabled = true;
        printTextTestButton.hidden = true;
        printTextTestHint.hidden = true;
        printButtonTooltip.dataset.tooltip = message;
        printButtonTooltip.setAttribute('aria-label', message || 'Print');
    };

    const setContentMode = (mode) => {
        contentMode = mode;
        const isBarcode = mode === 'barcode';
        barcodeControls.hidden = !isBarcode;
        imageControls.hidden = isBarcode;
        barcodeModeButton.classList.toggle('is-active', isBarcode);
        imageModeButton.classList.toggle('is-active', !isBarcode);
        barcodeModeButton.setAttribute('aria-pressed', String(isBarcode));
        imageModeButton.setAttribute('aria-pressed', String(!isBarcode));
        dragHint.hidden = isBarcode || !importedImage;
        drawLabel();
        setPrintAvailability();
    };

    const clearImportedImage = () => {
        imageLoadToken += 1;
        if (importedImageUrl) URL.revokeObjectURL(importedImageUrl);
        importedImageUrl = null;
        importedImage = null;
        imageInput.value = '';
        imageName.textContent = '';
        imageSize.textContent = '';
        selectedImage.hidden = true;
        imageZoom.disabled = true;
        imageZoom.value = '100';
        zoomValue.value = '100%';
        imageZoomValue = 1;
        imageOffsetX = 0;
        imageOffsetY = 0;
        dragHint.hidden = true;
        drawLabel();
        setPrintAvailability();
    };

    const loadImportedImage = (file) => {
        const extension = file.name.split('.').pop()?.toLowerCase();
        const supported = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(file.type)
            || ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(extension);
        if (!supported) {
            setNotice('Choose a PNG, JPG, WebP, or SVG image.', 'error');
            imageInput.value = '';
            return;
        }

        const nextUrl = URL.createObjectURL(file);
        const image = new Image();
        const token = ++imageLoadToken;
        image.onload = () => {
            if (token !== imageLoadToken) {
                URL.revokeObjectURL(nextUrl);
                return;
            }
            if (!image.naturalWidth || !image.naturalHeight) {
                URL.revokeObjectURL(nextUrl);
                imageInput.value = '';
                setNotice('Could not read that image. Choose a PNG, JPG, WebP, or SVG file.', 'error');
                return;
            }
            if (importedImageUrl) URL.revokeObjectURL(importedImageUrl);
            importedImageUrl = nextUrl;
            importedImage = image;
            imageName.textContent = file.name;
            imageSize.textContent = `${image.naturalWidth} × ${image.naturalHeight} px`;
            selectedImage.hidden = false;
            imageZoom.disabled = false;
            imageZoomValue = 1;
            imageZoom.value = '100';
            zoomValue.value = '100%';
            imageOffsetX = 0;
            imageOffsetY = 0;
            dragHint.hidden = false;
            drawLabel();
            setPrintAvailability();
            setNotice('Image loaded. Drag it in the label to position the crop.', 'success');
        };
        image.onerror = () => {
            URL.revokeObjectURL(nextUrl);
            if (token !== imageLoadToken) return;
            imageInput.value = '';
            setNotice('Could not open that image. Choose a PNG, JPG, WebP, or SVG file.', 'error');
        };
        image.src = nextUrl;
    };

    const setConnectionStatus = (state, text) => {
        connectionStatus.dataset.state = state;
        connectionStatusText.textContent = text;
    };

    const setNotice = (message, kind = 'info') => {
        browserNotice.textContent = message;
        browserNotice.className = `notice notice-${kind}`;
    };


    const describeUuid = (uuid) => {
        const names = {
            '0000180a-0000-1000-8000-00805f9b34fb': 'Device Information',
            '0000180f-0000-1000-8000-00805f9b34fb': 'Battery Service',
            '000018f0-0000-1000-8000-00805f9b34fb': 'Printer service (common UUID)',
            '0000ffe0-0000-1000-8000-00805f9b34fb': 'Vendor service (FFE0)',
        };
        return names[uuid.toLowerCase()] ?? uuid;
    };

    const readDeviceInfo = async (service) => {
        const values = [];
        for (const [uuid, label] of Object.entries(deviceInfoFields)) {
            try {
                const characteristic = await service.getCharacteristic(uuid);
                if (!characteristic.properties.read) continue;
                const value = await characteristic.readValue();
                const decoded = new TextDecoder().decode(value).replace(/\0/g, '').trim();
                if (decoded) values.push(`${label}: ${decoded}`);
            } catch (error) {
                if (error.name !== 'NotFoundError') {
                    values.push(`${label}: could not read (${error.message})`);
                }
            }
        }
        return values;
    };

    const showServices = async (server) => {
        const services = await server.getPrimaryServices();
        serviceList.replaceChildren();

        if (services.length === 0) {
            const item = document.createElement('li');
            item.textContent = 'No accessible services were reported.';
            serviceList.append(item);
            serviceResults.hidden = false;
            return;
        }

        for (const service of services) {
            const item = document.createElement('li');
            const label = document.createElement('strong');
            label.textContent = describeUuid(service.uuid);
            item.append(label, document.createTextNode(` — ${service.uuid}`));

            if (service.uuid.toLowerCase() === '0000180a-0000-1000-8000-00805f9b34fb') {
                try {
                    const deviceInfo = await readDeviceInfo(service);
                    if (deviceInfo.length > 0) {
                        item.append(document.createElement('br'), document.createTextNode(deviceInfo.join('; ')));
                    }
                } catch (error) {
                    item.append(document.createElement('br'), document.createTextNode(`Could not read device information: ${error.message}`));
                }
            }

            try {
                const characteristics = await service.getCharacteristics();
                if (characteristics.length > 0) {
                    const access = characteristics.map((characteristic) => {
                        const properties = characteristic.properties;
                        const modes = [];
                        if (properties.write || properties.writeWithoutResponse) modes.push('write');
                        if (properties.notify || properties.indicate) modes.push('notify');
                        if (properties.read) modes.push('read');
                        return `${characteristic.uuid}${modes.length ? ` (${modes.join(', ')})` : ''}`;
                    });
                    item.append(document.createElement('br'), document.createTextNode(`Characteristics: ${access.join('; ')}`));
                }
            } catch (error) {
                item.append(document.createElement('br'), document.createTextNode(`Could not inspect characteristics: ${error.message}`));
            }

            serviceList.append(item);
        }

        serviceResults.hidden = false;
    };

    const onDisconnected = () => {
        activeDevice = null;
        printerWriteCharacteristic = null;
        setPrintAvailability();
        printerName.textContent = 'No printer selected';
        connectionMessage.textContent = 'The printer disconnected. You can try connecting again.';
        setConnectionStatus('idle', 'Disconnected');
        connectButton.hidden = false;
        connectButton.disabled = false;
        connectButtonText.textContent = 'Find Bluetooth printer';
        disconnectButton.hidden = true;
    };

    const connectToPrinter = async () => {
        if (!navigator.bluetooth) {
            setConnectionStatus('error', 'Not available');
            connectionMessage.textContent = 'This browser does not provide Bluetooth device access.';
            setNotice('Open this page in a supported browser such as Chrome or Edge on a secure page or localhost.', 'error');
            return;
        }

        connectButton.disabled = true;
        connectButtonText.textContent = 'Choose a device…';
        setNotice('Choose the printer in the Bluetooth device picker. If it does not appear, it may not expose Bluetooth Low Energy to this browser.', 'info');

        try {
            const device = await navigator.bluetooth.requestDevice({
                acceptAllDevices: true,
                optionalServices: bluetoothServiceIds,
            });
            activeDevice = device;
            device.addEventListener('gattserverdisconnected', onDisconnected);
            printerName.textContent = device.name || 'Bluetooth device';
            setConnectionStatus('idle', 'Connecting…');
            connectionMessage.textContent = 'Connecting to the selected device…';

            const server = await device.gatt.connect();
            setConnectionStatus('connected', 'Connected');
            connectionMessage.textContent = 'Connected. Checking the Bluetooth services this browser is allowed to inspect.';
            connectButton.hidden = true;
            connectButton.disabled = false;
            connectButtonText.textContent = 'Find Bluetooth printer';
            disconnectButton.hidden = false;

            try {
                await showServices(server);
                const printerService = await server.getPrimaryService('000018f0-0000-1000-8000-00805f9b34fb');
                const writeCharacteristic = await printerService.getCharacteristic('00002af1-0000-1000-8000-00805f9b34fb');
                if (writeCharacteristic.properties.write || writeCharacteristic.properties.writeWithoutResponse) {
                    printerWriteCharacteristic = writeCharacteristic;
                    setPrintAvailability();
                    nextStepMessage.textContent = 'BLE GATT is connected. Desktop printing is experimental; test one copy and inspect it before continuing.';
                    setNotice('Connected over BLE GATT. Desktop printing is experimental and may produce incomplete labels; test one copy first.', 'info');
                } else {
                    printerWriteCharacteristic = null;
                    nextStepMessage.textContent = 'Connected, but the printer write characteristic is not available. Printing is unavailable.';
                    setNotice('Connected, but the printer does not expose a writable characteristic.', 'error');
                }
            } catch (error) {
                printerWriteCharacteristic = null;
                setPrintAvailability();
                serviceList.replaceChildren();
                const item = document.createElement('li');
                item.textContent = `Connected, but the browser could not inspect the services: ${error.message}`;
                serviceList.append(item);
                serviceResults.hidden = false;
                nextStepMessage.textContent = 'Bluetooth connection succeeded, but the writable printer characteristic was not found.';
                setNotice('Connected, but the printer write characteristic could not be accessed.', 'error');
            }
        } catch (error) {
            activeDevice = null;
            if (error.name === 'NotFoundError') {
                setNotice('No device was selected. Try again and choose the printer from the browser picker.', 'info');
                setConnectionStatus('idle', 'Not connected');
            } else {
                setConnectionStatus('error', 'Connection failed');
                connectionMessage.textContent = error.message || 'The browser could not connect to that device.';
                setNotice(`Bluetooth connection failed: ${error.message || 'Unknown error'}`, 'error');
            }
            connectButton.disabled = false;
            connectButtonText.textContent = 'Find Bluetooth printer';
        }
    };

    barcodeInput.addEventListener('input', () => {
        const valid = barcodeInput.value === '' || encodeCode128B(barcodeInput.value) !== null;
        barcodeInput.setCustomValidity(valid ? '' : 'Enter up to 32 printable ASCII characters (letters, numbers, and basic symbols).');
        drawLabel();
        setPrintAvailability();
    });

    barcodeModeButton.addEventListener('click', () => setContentMode('barcode'));
    imageModeButton.addEventListener('click', () => setContentMode('image'));
    imageUploadPrompt.addEventListener('click', () => imageInput.click());
    document.querySelector('#replace-image').addEventListener('click', () => {
        imageInput.value = '';
        imageInput.click();
    });
    sampleImageButton.addEventListener('click', async () => {
        try {
            const response = await fetch(new URL('sample-barcode.svg', document.baseURI));
            if (!response.ok) throw new Error(`Image request failed with status ${response.status}`);
            const file = new File([await response.blob()], 'sample-barcode.svg', { type: 'image/svg+xml' });
            loadImportedImage(file);
        } catch (error) {
            setNotice(`Could not load the project test barcode: ${error.message}`, 'error');
        }
    });
    document.querySelector('#remove-image').addEventListener('click', () => {
        clearImportedImage();
        setNotice('The imported image was removed.', 'info');
    });

    imageInput.addEventListener('change', () => {
        const [file] = imageInput.files ?? [];
        if (file) loadImportedImage(file);
    });

    imageZoom.addEventListener('input', () => {
        imageZoomValue = Number(imageZoom.value) / 100;
        zoomValue.value = `${imageZoom.value}%`;
        drawLabel();
        setPrintAvailability();
    });

    labelCanvas.addEventListener('pointerdown', (event) => {
        if (contentMode !== 'image' || !importedImage || !event.isPrimary) return;
        const bounds = labelCanvas.getBoundingClientRect();
        dragPointer = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            scaleX: labelCanvas.width / bounds.width,
            scaleY: labelCanvas.height / bounds.height,
        };
        labelCanvas.setPointerCapture(event.pointerId);
        labelCanvas.classList.add('is-dragging');
        dragHint.hidden = true;
        event.preventDefault();
    });

    labelCanvas.addEventListener('pointermove', (event) => {
        if (!dragPointer || event.pointerId !== dragPointer.id) return;
        imageOffsetX += (event.clientX - dragPointer.x) * dragPointer.scaleX;
        imageOffsetY += (event.clientY - dragPointer.y) * dragPointer.scaleY;
        dragPointer.x = event.clientX;
        dragPointer.y = event.clientY;
        drawLabel();
    });

    const stopDragging = (event) => {
        if (!dragPointer || event.pointerId !== dragPointer.id) return;
        dragPointer = null;
        labelCanvas.classList.remove('is-dragging');
    };
    labelCanvas.addEventListener('pointerup', stopDragging);
    labelCanvas.addEventListener('pointercancel', stopDragging);
    labelCanvas.addEventListener('lostpointercapture', stopDragging);

    downloadLabelButton.addEventListener('click', () => {
        if (contentMode === 'barcode' && !encodeCode128B(barcodeInput.value)) {
            setNotice('Enter a valid barcode value before downloading the preview.', 'error');
            return;
        }
        if (contentMode === 'image' && !importedImage) {
            setNotice('Choose an image before downloading the preview.', 'error');
            return;
        }
        labelCanvas.toBlob((blob) => {
            if (!blob) {
                setNotice('The label preview could not be exported. Try a different image.', 'error');
                return;
            }
            const downloadUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = downloadUrl;
            link.download = contentMode === 'barcode'
                ? `barcode-${barcodeInput.value.replace(/[^A-Za-z0-9_-]/g, '_') || 'label'}-50x30mm.png`
                : 'image-label-50x30mm.png';
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
        }, 'image/png');
    });

    printLabelButton.addEventListener('click', async () => {
        if (isPrinting) return;
        if (nativePrinterBridge) {
            if (!nativePrinterBridge.isConnected()) {
                setNotice('Connect to the printer first, then press Print.', 'error');
                return;
            }
            if (contentMode === 'image' && !importedImage) {
                setNotice('Import an image before printing.', 'error');
                return;
            }
            if (contentMode === 'barcode' && (!encodeCode128B(barcodeInput.value) || barcodeInput.value.includes('"'))) {
                setNotice('Enter a valid barcode value before printing.', 'error');
                return;
            }
            const copies = Number(copiesInput.value);
            if (!Number.isSafeInteger(copies) || copies < 1 || copies > 100) {
                setNotice('Enter a whole number of copies from 1 to 100.', 'error');
                return;
            }

            isPrinting = true;
            setPrintAvailability();
            printHint.textContent = `Preparing ${copies} 50×30 mm label${copies === 1 ? '' : 's'} over Bluetooth Classic RFCOMM. Stop if output fragments.`;
            try {
                const blob = await new Promise((resolve, reject) => {
                    labelCanvas.toBlob((result) => result ? resolve(result) : reject(new Error('Could not render the label image.')), 'image/png');
                });
                const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(new Error('Could not encode the label image.'));
                    reader.readAsDataURL(blob);
                });
                const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
                if (!nativePrinterBridge.printLabel(base64, copies)) {
                    throw new Error('The native printer connection is busy or disconnected.');
                }
                printHint.textContent = `${copies} label${copies === 1 ? '' : 's'} sent over Bluetooth Classic. Check the output before another job.`;
                setNotice(`${copies} label${copies === 1 ? '' : 's'} sent. Check the physical output.`, 'info');
            } catch (error) {
                isPrinting = false;
                printHint.textContent = 'The label job could not be sent. Check the printer connection before retrying.';
                setNotice(`Print failed: ${error.message}`, 'error');
                setPrintAvailability();
            }
            return;
        }
        if (!printerWriteCharacteristic) {
            setNotice('Connect to the printer first, then press Print again.', 'error');
            return;
        }
        const copies = Number(copiesInput.value);
        if (!Number.isSafeInteger(copies) || copies < 1 || copies > 100) {
            setNotice('Enter a whole number of copies from 1 to 100.', 'error');
            return;
        }

        isPrinting = true;
        setPrintAvailability();
        printHint.textContent = `Sending ${copies} experimental BLE raster label${copies === 1 ? '' : 's'}. Stop if output fragments, prints partially, or feeds blanks.`;
        try {
            await writeBleJob(createTsplBitmapJob(copies));
            printHint.textContent = 'Experimental BLE raster job sent. Inspect the label before sending another job.';
            setNotice('Experimental BLE job sent. Check the physical output before continuing.', 'info');
        } catch (error) {
            printHint.textContent = 'The experimental BLE print failed. Check the printer before retrying.';
            setNotice(`Print failed: ${error.message}`, 'error');
        } finally {
            isPrinting = false;
            setPrintAvailability();
        }
    });

    printTextTestButton.addEventListener('click', async () => {
        if (isPrinting) return;
        if (!printerWriteCharacteristic) {
            setNotice('Connect to the printer first, then run the text test.', 'error');
            return;
        }

        const job = new TextEncoder().encode([
            `SIZE ${LABEL_WIDTH_MM} mm,${LABEL_HEIGHT_MM} mm`,
            'CLS',
            'TEXT 100,100,"0",0,1,1,"BLUETOOTH TEST"',
            'PRINT 1',
            '',
        ].join('\r\n'));

        isPrinting = true;
        setPrintAvailability();
        printHint.textContent = 'The text test is unavailable. Use the label preview Print button for the experimental BLE raster job.';
        try {
            if (Number.isFinite(printerWriteCharacteristic.maxWriteValueLength)
                && job.length > printerWriteCharacteristic.maxWriteValueLength) {
                throw new Error('The TSPL text test exceeds the printer Bluetooth write limit. It was not split.');
            }
            if (printerWriteCharacteristic.properties.write && printerWriteCharacteristic.writeValueWithResponse) {
                await printerWriteCharacteristic.writeValueWithResponse(job);
            } else if (printerWriteCharacteristic.properties.writeWithoutResponse && printerWriteCharacteristic.writeValueWithoutResponse) {
                await printerWriteCharacteristic.writeValueWithoutResponse(job);
            } else {
                throw new Error('The printer characteristic does not support writing.');
            }
            printHint.textContent = 'One text test command was sent. Check the output; do not retry if it feeds blank.';
            setNotice('One text-only TSPL test was sent. Check the physical output before continuing.', 'success');
        } catch (error) {
            printHint.textContent = 'The text test failed. Check the printer before retrying.';
            setNotice(`Text test failed: ${error.message}`, 'error');
        } finally {
            isPrinting = false;
            setPrintAvailability();
        }
    });

    copiesInput.addEventListener('input', () => {
        const copies = Number(copiesInput.value);
        const valid = Number.isSafeInteger(copies) && copies >= 1 && copies <= 100;
        copiesInput.setCustomValidity(valid ? '' : 'Enter a whole number from 1 to 100.');
        setPrintAvailability();
    });

    window.onNativePrinterStatus = (connected, name, message) => {
        setConnectionStatus(connected ? 'connected' : 'idle', connected ? 'Connected' : 'Disconnected');
        printerName.textContent = name || (connected ? 'Bluetooth printer' : 'No printer selected');
        connectionMessage.textContent = message || (connected
            ? 'Connected over Bluetooth Classic RFCOMM.'
            : 'Connect to a paired S1 printer to print.');
        connectButton.hidden = Boolean(connected);
        connectButton.disabled = false;
        connectButtonText.textContent = 'Find Bluetooth printer';
        disconnectButton.hidden = !connected;
        nextStepMessage.textContent = connected
            ? 'RFCOMM is connected. The preview is sized for 50×30 mm labels.'
            : 'Pair the S1 in Android Bluetooth settings, then connect here.';
        setPrintAvailability();
        if (message) setNotice(message, connected ? 'success' : 'info');
    };

    window.onNativePrintResult = (success, message) => {
        isPrinting = false;
        printHint.textContent = message;
        setNotice(message, success ? 'success' : 'error');
        setPrintAvailability();
    };

    if (nativePrinterBridge) {
        sampleImageButton.hidden = true;
        connectionMessage.textContent = 'Pair the S1 in Android Bluetooth settings, then connect over Bluetooth Classic.';
        nextStepMessage.textContent = 'The Android app uses the Bluetooth Classic RFCOMM transport required by this printer.';
        connectButtonText.textContent = 'Connect to paired printer';
        browserNotice.textContent = 'Android prints over Bluetooth Classic RFCOMM. Desktop BLE raster printing is experimental; test one copy and inspect it carefully.';
        printHint.textContent = 'One-copy Android printing is enabled for testing. If output fragments or feeds blanks, stop the printer immediately.';
    } else {
        browserNotice.textContent = 'Desktop BLE raster printing is experimental and has previously produced incomplete output. Test one copy first; Android RFCOMM remains the reliable option.';
        printHint.textContent = 'Print requires a connected printer and valid label. Desktop BLE printing is experimental; test one copy first.';
    }

    drawLabel();
    setPrintAvailability();

    connectButton.addEventListener('click', () => {
        if (nativePrinterBridge) nativePrinterBridge.connect();
        else connectToPrinter();
    });

    disconnectButton.addEventListener('click', () => {
        if (nativePrinterBridge) {
            nativePrinterBridge.disconnect();
        } else if (activeDevice?.gatt?.connected) {
            activeDevice.gatt.disconnect();
        } else {
            onDisconnected();
        }
    });

    if (!navigator.bluetooth && !nativePrinterBridge) {
        setNotice('Bluetooth access is not available in this browser. Try a current version of Chrome or Edge on a secure page or localhost.', 'error');
    }

    window.addEventListener('beforeunload', () => {
        if (activeDevice?.gatt?.connected) activeDevice.gatt.disconnect();
    });
})();
