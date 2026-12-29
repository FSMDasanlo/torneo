const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createGallery({ failingFile, failDelete = false } = {}) {
    const uploads = [];
    const updates = [];
    const deleted = [];
    const elements = {
        uploadProgressContainer: { style: {} },
        uploadProgress: {},
        uploadImagesBtn: {},
        imageUpload: { value: 'files' },
        galleryMessage: { classList: { toggle() {} } }
    };
    let sequence = 0;
    const context = vm.createContext({
        document: { getElementById: id => elements[id] },
        db: {
            collection: () => ({
                doc: id => id ? {
                    update: async data => updates.push({ id, data })
                } : { id: `unique-${++sequence}` }
            })
        },
        storage: {
            ref: uploadPath => ({
                put: file => {
                    uploads.push(uploadPath);
                    return {
                        snapshot: { ref: { getDownloadURL: async () => `url:${uploadPath}` } },
                        on: (event, progress, failure, complete) => {
                            if (file.name === failingFile) failure(new Error('upload failed'));
                            else {
                                progress({ bytesTransferred: 1, totalBytes: 1 });
                                complete();
                            }
                        }
                    };
                }
            }),
            refFromURL: url => ({
                delete: async () => {
                    if (failDelete) throw new Error('delete failed');
                    deleted.push(url);
                }
            })
        },
        firebase: {
            firestore: {
                FieldValue: {
                    arrayUnion: url => ({ action: 'union', url }),
                    arrayRemove: url => ({ action: 'remove', url })
                }
            }
        },
        currentTournamentId: 'pozo-123',
        console: { error() {} }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'gallery.js'), 'utf8'), context);
    return { context, elements, uploads, updates, deleted };
}

test('la galería sube imágenes con nombres únicos al torneo correcto', async () => {
    const gallery = createGallery();
    await gallery.context.uploadImages([{ name: 'foto.png' }, { name: 'foto.png' }], 'pozo-123');
    assert.equal(gallery.uploads.length, 2);
    assert.notEqual(gallery.uploads[0], gallery.uploads[1]);
    assert.ok(gallery.uploads.every(upload => upload.startsWith('tournaments/pozo-123/')));
    assert.deepEqual(gallery.updates.map(update => update.id), ['pozo-123', 'pozo-123']);
    assert.ok(gallery.updates.every(update => update.data.gallery.action === 'union'));
    assert.match(gallery.elements.galleryMessage.textContent, /correctamente/);
    assert.equal(gallery.elements.uploadImagesBtn.disabled, false);
});

test('informa de errores parciales y solo registra las imágenes subidas', async () => {
    const gallery = createGallery({ failingFile: 'error.png' });
    await gallery.context.uploadImages([{ name: 'bien.png' }, { name: 'error.png' }], 'pozo-123');
    assert.equal(gallery.updates.length, 1);
    assert.match(gallery.elements.galleryMessage.textContent, /1 de 2/);
    assert.equal(gallery.elements.imageUpload.value, '');
    assert.equal(gallery.elements.uploadProgressContainer.style.display, 'none');
    assert.equal(gallery.elements.uploadImagesBtn.disabled, false);
});

test('elimina la imagen y su referencia, sin modificar Firestore si falla Storage', async () => {
    const gallery = createGallery();
    await gallery.context.deleteImage('url:foto');
    assert.deepEqual(gallery.deleted, ['url:foto']);
    assert.equal(gallery.updates[0].id, 'pozo-123');
    assert.equal(gallery.updates[0].data.gallery.action, 'remove');
    const failing = createGallery({ failDelete: true });
    await failing.context.deleteImage('url:foto');
    assert.equal(failing.updates.length, 0);
    assert.match(failing.elements.galleryMessage.textContent, /Error al eliminar/);
});

test('el carrusel muestra la imagen restante tras eliminar otra', () => {
    const gallery = createGallery();
    let slides = [{ style: {} }, { style: {} }];
    gallery.context.document.querySelectorAll = () => slides;
    gallery.context.showSlide(1);
    assert.equal(slides[1].style.display, 'block');
    slides = [{ style: {} }];
    gallery.context.showSlide(0);
    assert.equal(slides[0].style.display, 'block');
});
