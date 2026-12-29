/* global db, storage, firebase, currentTournamentId, showConfirm */

let slideIndex = 0;

function showGalleryNotification(message, type) {
    const status = document.getElementById('galleryMessage');
    status.textContent = message;
    status.classList.toggle('gallery-message-error', type === 'error');
}

function renderGallery(imageUrls = []) {
    const slideContainer = document.querySelector('.carousel-slide');
    if (!slideContainer) return;

    if (imageUrls && imageUrls.length > 0) {
        slideContainer.innerHTML = imageUrls.map(url => `
            <div class="carousel-item">
                <img src="${url}" alt="Foto del torneo">
                <button class="btn-delete-img" title="Eliminar imagen"><i class="fas fa-trash-alt"></i></button>
            </div>
        `).join('');

        slideContainer.querySelectorAll('.btn-delete-img').forEach((button, index) => {
            button.disabled = !storage;
            button.onclick = async () => {
                const imageUrlToDelete = imageUrls[index];
                const confirmed = await showConfirm({
                    title: 'Eliminar Imagen',
                    message: '¿Estás seguro de que quieres eliminar esta imagen de la galería?',
                    isDanger: true
                });
                if (confirmed) deleteImage(imageUrlToDelete);
            };
        });

        showSlide(imageUrls.length - 1);
    } else {
        slideContainer.innerHTML = '<p>Aún no hay imágenes en la galería. ¡Sube la primera!</p>';
    }
}

function moveSlide(n) {
    showSlide(slideIndex += n);
}

function showSlide(n) {
    const slides = document.querySelectorAll('.carousel-slide .carousel-item');
    if (slides.length === 0) return;

    if (n >= slides.length) slideIndex = 0;
    else if (n < 0) slideIndex = slides.length - 1;
    else slideIndex = n;

    slides.forEach(slide => slide.style.display = 'none');
    slides[slideIndex].style.display = 'block';
}

async function uploadImages(files, tournamentId) {
    const uploadProgressContainer = document.getElementById('uploadProgressContainer');
    const uploadProgress = document.getElementById('uploadProgress');
    const uploadButton = document.getElementById('uploadImagesBtn');
    const imageInput = document.getElementById('imageUpload');

    uploadProgressContainer.style.display = 'block';
    uploadProgress.value = 0;
    uploadButton.disabled = true;

    try {
        const uploadPromises = Array.from(files).map(file => new Promise((resolve, reject) => {
            const uniqueId = db.collection('tournaments').doc().id;
            const imageRef = storage.ref(`tournaments/${tournamentId}/${Date.now()}_${uniqueId}_${file.name}`);
            const uploadTask = imageRef.put(file);
            uploadTask.on('state_changed',
                snapshot => {
                    uploadProgress.value = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                },
                error => {
                    console.error('Error al subir la imagen:', error);
                    reject(error);
                },
                () => {
                    uploadTask.snapshot.ref.getDownloadURL().then(downloadURL => {
                        const tournamentRef = db.collection('tournaments').doc(tournamentId);
                        tournamentRef.update({
                            gallery: firebase.firestore.FieldValue.arrayUnion(downloadURL)
                        }).then(resolve).catch(reject);
                    }).catch(reject);
                }
            );
        }));
        const results = await Promise.allSettled(uploadPromises);
        const failures = results.filter(result => result.status === 'rejected');
        if (failures.length) {
            failures.forEach(result => console.error('Error al subir la imagen:', result.reason));
            const succeeded = results.length - failures.length;
            if (succeeded) imageInput.value = '';
            showGalleryNotification(
                `Se han subido ${succeeded} de ${results.length} imágenes. Selecciona de nuevo las que faltan.`,
                'error'
            );
        } else {
            showGalleryNotification('Todas las imágenes se han subido correctamente.', 'success');
            imageInput.value = '';
        }
    } catch (error) {
        console.error('Ocurrió un error durante la subida de imágenes:', error);
        showGalleryNotification('Error al subir una o más imágenes.', 'error');
    } finally {
        uploadProgressContainer.style.display = 'none';
        uploadButton.disabled = false;
    }
}

async function deleteImage(imageUrl) {
    if (!currentTournamentId) {
        showGalleryNotification('ID de torneo no encontrado. No se puede eliminar la imagen.', 'error');
        return;
    }

    try {
        const imageRef = storage.refFromURL(imageUrl);
        await imageRef.delete();
        const tournamentRef = db.collection('tournaments').doc(currentTournamentId);
        await tournamentRef.update({
            gallery: firebase.firestore.FieldValue.arrayRemove(imageUrl)
        });
        showGalleryNotification('Imagen eliminada correctamente.', 'success');
    } catch (error) {
        console.error('Error al eliminar la imagen:', error);
        showGalleryNotification('Error al eliminar la imagen. Revisa la consola para más detalles.', 'error');
    }
}

function initializeGallery() {
    const uploadButton = document.getElementById('uploadImagesBtn');
    const imageInput = document.getElementById('imageUpload');
    if (!storage) {
        uploadButton.disabled = true;
        showGalleryNotification('La galería no está disponible: no se pudo cargar Firebase Storage.', 'error');
    }
    uploadButton.addEventListener('click', () => {
        const files = imageInput.files;
        if (!files.length) {
            showGalleryNotification('Por favor, selecciona al menos una imagen.', 'error');
            return;
        }
        uploadImages(files, currentTournamentId);
    });
    document.querySelector('.carousel-button.prev').addEventListener('click', () => moveSlide(-1));
    document.querySelector('.carousel-button.next').addEventListener('click', () => moveSlide(1));
}
