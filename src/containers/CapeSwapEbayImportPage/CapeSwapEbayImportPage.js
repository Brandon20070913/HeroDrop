import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { denormalisedResponseEntities } from '../../util/data';
import {
  fetchAiFeatures,
  postAi,
  aiErrorMessageId,
  ebayDraftToFix,
  isEbayDraft,
} from '../../util/capeswapAi';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { LayoutSingleColumn, Page } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import EbayImportView from './EbayImportView';
import PhotoSorter from './PhotoSorter/PhotoSorter';
import css from './CapeSwapEbayImportPage.module.css';

// The server takes files of up to 5 million characters; an eBay file of 200 listings is far
// smaller.
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const DRAFTS_SHOWN = 100;
// The photo area sorts photos into up to 300 drafts (3 pages of 100)
const DRAFT_PAGES = 3;

const readFileText = file =>
  new Promise((resolve, reject) => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(`${reader.result || ''}`);
    reader.onerror = () => reject(new Error('unreadable'));
    reader.readAsText(file);
  });

const looksLikeCsv = file => /\.(csv|txt)$/i.test(file?.name || '');

// An own listing => a row of the drafts list. The item number and custom label from the file
// are the seller's own (private) data: the photo area matches photo file names with them, in the
// browser. They are only ever shown as plain text, never as a link.
const toDraftRow = (listing, categoryKey) => {
  const ai = listing.attributes?.privateData?.capeswapAi || {};
  return {
    id: listing.id.uuid,
    title: listing.attributes.title,
    price: listing.attributes.price || null,
    ebayPrice: ai.ebayPrice || null,
    ebayQuantity: ai.ebayQuantity || null,
    toFix: ebayDraftToFix(listing, categoryKey),
    listingType: listing.attributes?.publicData?.listingType || null,
    photoCount: (listing.images || []).length,
    itemNumber: ai.ebayItemNumber || null,
    customLabel: ai.ebayCustomLabel || null,
  };
};

// The seller's imported drafts, newest first. Uses the site's own Sharetribe connection (the one
// every page uses), through the store.
const fetchEbayDrafts = categoryKey => async (dispatch, getState, sdk) => {
  const drafts = [];
  for (let page = 1; page <= DRAFT_PAGES; page += 1) {
    const response = await sdk.ownListings.query({
      states: ['draft'],
      perPage: 100,
      page,
      include: ['images'],
      'fields.image': ['variants.square-small'],
    });
    denormalisedResponseEntities(response)
      .filter(isEbayDraft)
      .forEach(l => drafts.push(toDraftRow(l, categoryKey)));
    const totalPages = response?.data?.meta?.totalPages || 1;
    if (page >= totalPages) {
      break;
    }
  }
  return drafts;
};

/**
 * CapeSwap AI: Import your listings. The seller uploads the file of active listings they
 * downloaded from eBay Seller Hub; the site's server reads it and turns each item into a
 * draft (in groups of 20). Then every imported draft is listed with what it still needs and a
 * button to open it.
 *
 * - CapeSwap never contacts eBay: no picture, page or address in the file is opened. The seller
 *   adds their own photo files (the photo area below, or each draft).
 * - Before any draft is made, the seller ticks "These are my own photos and words, and I'll end
 *   or update my eBay listing when an item sells on CapeSwap". The server checks it too.
 * - Nothing is published: every draft waits for the seller. The file is not kept.
 *
 * Shows only while AI_IMPORT_ENABLED is on (the server says so). Signed-in users only.
 */
export const CapeSwapEbayImportPageComponent = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const dispatch = useDispatch();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const [phase, setPhase] = useState('loading');
  const [file, setFile] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [pickError, setPickError] = useState(null);
  const [readError, setReadError] = useState(null);
  const [progress, setProgress] = useState(null);
  const [readInfo, setReadInfo] = useState(null);
  const [result, setResult] = useState(null);
  const [stopped, setStopped] = useState(null);
  const [drafts, setDrafts] = useState(null);
  const [aiPhotos, setAiPhotos] = useState(false);
  const importRef = useRef(null); // { importId, offset, batchSize, rows }
  const createdRef = useRef([]);
  const mountedRef = useRef(true);

  const categoryKey = config.categoryConfiguration?.key || 'categoryLevel';
  const fieldLabels = (config.listing?.listingFields || []).reduce(
    (labels, f) => ({ ...labels, [f.key]: f.saveConfig?.label || f.label || f.key }),
    {}
  );

  const loadDrafts = useCallback(() => {
    dispatch(fetchEbayDrafts(categoryKey))
      .then(found => {
        if (mountedRef.current) {
          // Sharetribe's search can take a few seconds to show a new draft: until it does, the
          // drafts made on this visit are shown from the import's own answer
          const foundIds = new Set(found.map(d => d.id));
          const notYetFound = createdRef.current.filter(d => d.id && !foundIds.has(d.id));
          setDrafts([...notYetFound, ...found]);
        }
      })
      .catch(() => {
        // The list could not be loaded: show the drafts made on this visit instead
        if (mountedRef.current) {
          setDrafts(createdRef.current.length ? [...createdRef.current] : null);
        }
      });
  }, [dispatch, categoryKey]);

  useEffect(() => {
    mountedRef.current = true;
    fetchAiFeatures().then(features => {
      if (!mountedRef.current) {
        return;
      }
      setPhase(features.import ? 'pick' : 'off');
      setAiPhotos(features.photoMatch);
      if (features.import) {
        loadDrafts();
      }
    });
    return () => {
      mountedRef.current = false;
    };
  }, [loadDrafts]);

  const onPickFile = picked => {
    setReadError(null);
    if (!looksLikeCsv(picked)) {
      setFile(null);
      setPickError('HeroDrop.ai.import.notCsv');
      return;
    }
    if (picked.size > MAX_FILE_BYTES) {
      setFile(null);
      setPickError('HeroDrop.ai.import.tooBig');
      return;
    }
    setPickError(null);
    setFile(picked);
  };

  // Turns the rows into drafts, a group at a time, from the given place in the file
  const mapFrom = async startOffset => {
    const current = importRef.current;
    let offset = startOffset;
    setPhase('working');
    setStopped(null);
    while (offset !== null && mountedRef.current) {
      setProgress({ done: offset, total: current.rows });
      const answer = await postAi('/api/ai/import/map', { importId: current.importId, offset });
      if (!mountedRef.current) {
        return;
      }
      if (!answer.ok) {
        setStopped({
          messageId: aiErrorMessageId(answer.error, 'import'),
          done: offset,
          total: current.rows,
          // A group can be tried again unless the import is gone
          canRetry: !['expired', 'limit-day', 'off', 'login'].includes(answer.error),
        });
        current.offset = offset;
        setPhase('done');
        loadDrafts();
        return;
      }
      createdRef.current = [...answer.created, ...createdRef.current];
      setResult(prev => ({
        created: (prev?.created || 0) + answer.created.length,
        skipped: [...(prev?.skipped || []), ...answer.skipped],
      }));
      offset = answer.next;
    }
    setProgress({ done: current.rows, total: current.rows });
    setPhase('done');
    loadDrafts();
  };

  const onStart = async () => {
    // The seller's promise comes first: no file is sent until the box is ticked
    if (!file || !confirmed) {
      return;
    }
    setPhase('reading');
    setReadError(null);
    setResult({ created: 0, skipped: [] });
    setStopped(null);
    createdRef.current = [];
    let csv;
    try {
      csv = await readFileText(file);
    } catch (e) {
      setReadError('HeroDrop.ai.error.badFile');
      setPhase('pick');
      return;
    }
    const answer = await postAi('/api/ai/import/read', { csv, confirmed: true });
    csv = null;
    if (!mountedRef.current) {
      return;
    }
    if (!answer.ok) {
      setReadError(aiErrorMessageId(answer.error, 'import'));
      setPhase('pick');
      return;
    }
    importRef.current = {
      importId: answer.importId,
      rows: answer.rows,
      batchSize: answer.batchSize,
      offset: 0,
    };
    setReadInfo({
      rows: answer.rows,
      rowsInFile: answer.rowsInFile,
      truncated: answer.truncated,
    });
    mapFrom(0);
  };

  const onRetry = () => {
    if (importRef.current) {
      mapFrom(importRef.current.offset);
    }
  };

  const onReset = () => {
    importRef.current = null;
    setFile(null);
    // Each file needs its own tick
    setConfirmed(false);
    setPickError(null);
    setReadError(null);
    setProgress(null);
    setReadInfo(null);
    setResult(null);
    setStopped(null);
    setPhase('pick');
  };

  const title = intl.formatMessage(
    { id: 'HeroDrop.ai.import.schemaTitle' },
    { marketplaceName: config.marketplaceName }
  );

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.ai.import.title" />
            </h1>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.ai.import.intro" />
            </p>
          </header>
          <EbayImportView
            phase={phase}
            file={file}
            confirmed={confirmed}
            pickError={pickError}
            readError={readError}
            progress={progress}
            readInfo={readInfo}
            result={result}
            stopped={stopped}
            drafts={drafts ? drafts.slice(0, DRAFTS_SHOWN) : null}
            moreDrafts={!!drafts && drafts.length > DRAFTS_SHOWN}
            fieldLabels={fieldLabels}
            photoArea={
              drafts && drafts.length > 0 ? (
                <PhotoSorter
                  drafts={drafts}
                  aiOn={aiPhotos}
                  listingTypes={config.listing?.listingTypes || []}
                  onPhotosAdded={loadDrafts}
                />
              ) : null
            }
            onPickFile={onPickFile}
            onConfirm={setConfirmed}
            onStart={onStart}
            onRetry={onRetry}
            onReset={onReset}
          />
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

const CapeSwapEbayImportPage = props => <CapeSwapEbayImportPageComponent {...props} />;

export default CapeSwapEbayImportPage;
